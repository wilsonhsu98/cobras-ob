// 分隊選秀的規則（純函式，不碰 Firestore）。actions.js 的交易與畫面共用同一份，
// 畫面上的「輪到誰」「還剩幾人」才會跟實際寫入的結果一致。
//
// drafts/{draftId}：
//   title, year（這一季的年度，分隊頁的下拉單用）,
//   teams[{ id, name, captainId }]（固定兩隊）、pool[playerId]（選秀名單，不含隊長）,
//   status（setup｜live｜done）、firstTeamId（先選的那隊，開始時決定）,
//   picks[{ id, n, round, teamId, playerId, at, byId, auto? }]（選秀紀錄，依選的順序；auto＝最後一位自動分配）,
//   moves[{ playerId, teamId|null, at, byId }]（選完之後的補分隊、調隊，同一個人以最後一筆為準）
//   games[{ id, date, kind, scores{隊 id: 得分}, at, byId }]（選完之後輸入的分隊賽戰績，規則在 lib/squad.js，跟賽程活動無關）
//
// 蛇形輪選：每一輪兩隊各選一人，下一輪順序倒過來（A B｜B A｜A B…），對兩隊比較公平。
// 隊員屬於哪隊，永遠由這份文件算出來（teamIdOf），不另外存在球員資料上
import { DRAFT_STATUS } from './constants';
import { newId } from './draw';

// 缺欄位的殘缺文件先補成預設值（被拒絕的寫入在退回前會先以本機暫存文件出現），不要讓一份壞資料拖垮整個 app
export const normalizeDraft = (d) => ({
  ...d,
  title: d.title ?? '',
  year: d.year ?? '',
  status: d.status ?? DRAFT_STATUS.setup,
  teams: d.teams ?? [],
  pool: d.pool ?? [],
  picks: d.picks ?? [],
  moves: d.moves ?? [],
  games: d.games ?? [],
});

// 畫面上兩隊的左右順序：決定誰先選之後，先選的那隊放左邊（選秀還沒開始時照設定的順序）。只管顯示，邏輯一律不看這個順序
export const orderedTeams = (draft) => {
  const i = draft.teams.findIndex((t) => t.id === draft.firstTeamId);
  return i > 0 ? [draft.teams[i], ...draft.teams.filter((_, j) => j !== i)] : draft.teams;
};
export const teamById = (draft, teamId) => draft.teams.find((t) => t.id === teamId) || null;
export const captainIds = (draft) => draft.teams.map((t) => t.captainId).filter(Boolean);

// ── 選秀進行中 ──
export const pickedIds = (draft) => new Set(draft.picks.map((p) => p.playerId));
// 還沒被選的人（照選秀名單的順序）
export const remainingIds = (draft) => {
  const taken = pickedIds(draft);
  return draft.pool.filter((id) => !taken.has(id));
};

export const roundOf = (k) => Math.floor(k / 2) + 1; // 第 k 手（0 起算）是第幾輪
export const totalRounds = (draft) => Math.ceil(draft.pool.length / 2);

// 第 k 手（0 起算，預設是下一手）輪到哪一隊。偶數輪由先選的隊先選，奇數輪倒過來
export function turnTeamId(draft, k = draft.picks.length) {
  const first = draft.firstTeamId;
  const other = draft.teams.find((t) => t.id !== first)?.id;
  const round = Math.floor(k / 2);
  const leader = round % 2 === 0 ? first : other;
  const follower = round % 2 === 0 ? other : first;
  return k % 2 === 0 ? leader : follower;
}

// 現在輪到誰：{ teamId, round }；不是進行中就回 null
export const currentTurn = (draft) => (
  draft.status === DRAFT_STATUS.live && draft.firstTeamId && draft.picks.length < draft.pool.length
    ? { teamId: turnTeamId(draft), round: roundOf(draft.picks.length) }
    : null
);

// 能不能開始；不行就回傳原因（給畫面顯示），可以就回傳 null
export function startProblem(draft) {
  if (draft.status !== DRAFT_STATUS.setup) return '選秀已經開始了';
  if (draft.teams.length !== 2 || draft.teams.some((t) => !t.captainId)) return '請先設定兩隊的隊長';
  if (draft.teams[0].captainId === draft.teams[1].captainId) return '兩隊的隊長不能是同一個人';
  if (draft.pool.length < 2) return '選秀名單至少要有 2 人';
  return null;
}

// 選一個人：回傳要寫入的欄位。剩最後一位時不用再選，直接分配給下一手的那隊（auto），選秀隨即結束。
// 會丟出錯誤（訊息給畫面顯示）：不是進行中、這位已經被選走
export function pickPatch(draft, playerId, byId) {
  if (draft.status !== DRAFT_STATUS.live) throw new Error('選秀不在進行中');
  const left = remainingIds(draft);
  if (!left.includes(playerId)) throw new Error('這位已經被選走了');
  const picks = [...draft.picks];
  const add = (id, auto) => {
    const k = picks.length;
    picks.push({
      id: newId(), n: k + 1, round: roundOf(k), teamId: turnTeamId(draft, k), playerId: id, at: Date.now(), byId,
      ...(auto ? { auto: true } : {}),
    });
  };
  add(playerId, false);
  const rest = left.filter((id) => id !== playerId);
  if (rest.length === 1) add(rest[0], true);
  return { picks, status: picks.length >= draft.pool.length ? DRAFT_STATUS.done : DRAFT_STATUS.live };
}

// 撤銷上一手（按錯人）。最後一位是自動分配的，會連同前一手一起撤銷。選完之後已經有補分隊、調隊的紀錄就不能撤銷了
export function undoPatch(draft) {
  if (draft.status === DRAFT_STATUS.setup) throw new Error('選秀還沒開始');
  if (draft.moves.length) throw new Error('選完之後已經有補分隊、調隊的紀錄，不能撤銷');
  if (!draft.picks.length) throw new Error('還沒有人被選');
  const last = draft.picks[draft.picks.length - 1];
  return { picks: draft.picks.slice(0, last.auto ? -2 : -1), status: DRAFT_STATUS.live };
}

// ── 分隊結果 ──
// 這個人在這一季屬於哪隊（沒有就回 null）：選完之後的調動（moves）最優先，其次是隊長，最後是選秀紀錄
export function teamIdOf(draft, playerId) {
  const move = [...draft.moves].reverse().find((m) => m.playerId === playerId);
  if (move) return move.teamId ?? null;
  const captainOf = draft.teams.find((t) => t.captainId === playerId);
  if (captainOf) return captainOf.id;
  return draft.picks.find((p) => p.playerId === playerId)?.teamId ?? null;
}

// 選秀狀元：第一手選的人。自動分配的不算（選秀名單只剩一個人時沒有「選」），撤銷第一手後就沒有狀元
export function firstPickId(draft) {
  const first = draft.picks[0];
  return first && !first.auto ? first.playerId : null;
}

// 某隊的名單（球員代號）：隊長在最前面，接著依選秀順序，最後是選完之後補進來的
export function rosterIds(draft, teamId) {
  const captain = teamById(draft, teamId)?.captainId;
  const seen = new Set();
  return [captain, ...draft.picks.map((p) => p.playerId), ...draft.moves.map((m) => m.playerId)]
    .filter((id) => {
      if (!id || seen.has(id)) return false;
      seen.add(id);
      return teamIdOf(draft, id) === teamId;
    });
}

// 這隊名單裡投手、捕手各幾人（選秀時看「還缺什麼」）
export function batteryCount(players) {
  const has = (pos) => players.filter((p) => (p.positions || []).includes(pos)).length;
  return { pitcher: has('投手'), catcher: has('捕手') };
}
