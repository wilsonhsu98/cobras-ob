// 抽獎輪盤的運動計算（純函式，不碰畫面）。RouletteWheel.jsx 用 requestAnimationFrame 呼叫這裡算每一格的位置。
//
// 球落進哪一格，那格的人就是得主（沒有指針）。
//
// 同步的做法：Firestore 裡只有「開抽」與「得主」兩個時間點，輪盤的動畫是各手機自己播的：
//   - 轉動中：輪盤順時針、球逆時針，各手機自己勻速轉，角度不需要一樣
//   - 收到得主之後：輪盤與球從「現在的角度與速度」開始減速，球落進得主那一格。每支手機起點不同、算出來的總圈數與時間
//     也略有差異（約 3～6 秒），但最後的畫面一樣：球停在桌面上的哪個角度、落在格子的哪個位置，都由得獎紀錄的代號決定。
//
// 角度的約定：度，順時針為正，0 度在正上方。輪盤與球的角度都是「不取餘數的累計值」，畫的時候才轉成 CSS。
// 球的角度是桌面上的絕對角度；輪盤自己的座標：第 i 格（共 n 格）的中心在 (i + 0.5) × 360/n 度，
// 球在輪盤座標裡的角度 = 球的絕對角度 − 輪盤的角度。

export const SPIN_W = 330; // 轉動中輪盤順時針的角速度（度/秒）
export const SPIN_B = 640; // 轉動中球逆時針的角速度（度/秒）
export const SPIN_UP = 0.9; // 開抽後加速到全速的時間（秒）
export const R_TRACK = 0.915; // 球在外圈軌道上的半徑（占輪盤半徑的比例）
export const R_POCKET = 0.82; // 球落進格子後的半徑

const K = 2.6; // 減速曲線 1 - (1-s)^K 的次方。越大，最後越慢、懸念越久
const D0 = 4.6; // 減速時間的基準（秒）；實際依起點略有增減（轉動中的速度下約 3.2～6 秒）
const S_CATCH = 0.42; // 減速到這個進度之後，球開始被格子「接住」（修正它跟輪盤的相對位置）

const mod = (a, m) => ((a % m) + m) % m;
const wrap180 = (a) => mod(a + 180, 360) - 180;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
export const easeOut = (s) => 1 - (1 - s) ** K;

// 字串 → [0, 1)，用來讓每支手機對同一筆得獎紀錄算出同一個落點（FNV-1a）
export function hashUnit(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h / 2 ** 32;
}

// 球最後停在桌面的哪個角度（整圈都有可能，像真的輪盤不會每次都落在同一個位置）
export const ballRestAngle = (key) => hashUnit(`${key}:ball`) * 360;

// 球在得主那格裡偏離中心多遠（單位：一格的寬度，±0.25 以內，確保還在那一格裡）
export const pocketOffset = (key) => (hashUnit(`${key}:pocket`) - 0.5) * 0.5;

// 球在輪盤座標裡的最後位置（得主那格的中心附近）
const pocketAngle = (n, idx, key) => (idx + 0.5 + pocketOffset(key)) * (360 / n);

// 輪盤停下時的角度（對 360 取餘數的值）：讓得主那格剛好在球停的位置
export const wheelFinal = (n, idx, key) => ballRestAngle(key) - pocketAngle(n, idx, key);

// 2～3 人時輪盤只有兩三大塊，不像輪盤：把名單重複排進去，湊到至少 8 格。
// 照 A B C A B C… 的順序排，相鄰格不會是同一個人；每個人出現的次數一樣多，機會均等。
// 只剩 1 人不拆：整個輪盤就是他的一整圈（硬拆成八格寫八次同一個名字，反而奇怪）
export const MIN_POCKETS = 8;
export function spreadPockets(players) {
  const n = players.length;
  if (n <= 1 || n >= 4) return players;
  const copies = Math.ceil(MIN_POCKETS / n);
  return Array.from({ length: n * copies }, (_, k) => players[k % n]);
}

// 得主在輪盤上的哪一格。重複排列時同一個人有好幾格，由得獎紀錄代號雜湊挑一格（每支手機挑到同一格）；找不到回傳 -1
export function winnerPocket(pockets, playerId, key) {
  const hits = [];
  pockets.forEach((p, i) => { if (p.id === playerId) hits.push(i); });
  if (hits.length === 0) return -1;
  return hits[Math.floor(hashUnit(`${key}:copy`) * hits.length)];
}

// 球現在落在（或經過）第幾格
export const ballIndex = (w, b, n) => Math.min(n - 1, Math.floor(mod(b - w, 360) / (360 / n)));

/**
 * 收到得主時，規劃從現在到停下來的整段動作。
 * w、b：輪盤與球現在的角度；v：輪盤現在的角速度（度/秒）；n：幾格；idx：得主是第幾格；key：得獎紀錄代號。
 * 輪盤用 1-(1-s)^K 減速：起始速度是 K × 總角度 ÷ 時間，所以把時間定成 K × 總角度 ÷ 現在的速度，轉動中與減速的速度才接得起來。
 */
export function planStop({ w, b, v, n, idx, key }) {
  const v0 = Math.max(v, SPIN_W * 0.6);
  const target = wheelFinal(n, idx, key);
  const ideal = (v0 * D0) / K; // 理想的總角度；實際取「離它最近、且剛好讓得主那格停在球的位置」的角度
  let final = target + Math.round((w + ideal - target) / 360) * 360;
  if (final - w < 200) final += 360;
  const dw = final - w;
  const D = Math.min(7, Math.max(3.2, (K * dw) / v0));
  const db = (SPIN_B * D) / K; // 球自由運動（不修正）時逆時針轉過的總角度
  // 球最後要在輪盤的座標裡落在得主那格：取「離自由運動的終點最近」的那個等價角度，差距就是要修正的量（±180 度內）
  const psiEnd = (b - db) - (w + dw);
  const corr = wrap180(pocketAngle(n, idx, key) - psiEnd);
  return { w0: w, dw, b0: b, db, corr, D };
}

/** 減速進行到 s（0～1）時，輪盤角度、球的角度、球的半徑 */
export function stopAt(plan, s) {
  const e = easeOut(s);
  const w = plan.w0 + plan.dw * e;
  const free = plan.b0 - plan.db * e;
  const psi = (free - w) + plan.corr * smooth((s - S_CATCH) / (1 - S_CATCH));
  const r = R_TRACK + (R_POCKET - R_TRACK) * smooth((s - 0.36) / 0.3);
  return { w, b: w + psi, r };
}

/** 不播動畫、直接停在結果（晚進來的人、偏好減少動畫的人） */
export function restAt(n, idx, key) {
  const w = wheelFinal(n, idx, key);
  return { w, b: w + pocketAngle(n, idx, key), r: R_POCKET };
}
