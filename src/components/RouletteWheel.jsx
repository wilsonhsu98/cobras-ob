import { memo, useEffect, useLayoutEffect, useRef } from 'react';
import {
  R_TRACK, SPIN_B, SPIN_UP, SPIN_W, ballIndex, planStop, restAt, stopAt, winnerPocket,
} from '../lib/roulette';

// 輪盤本體（SVG，只畫一次）：外框 → 球的軌道 → 一人一格 → 中心。球不在這裡，另外疊在上面
const C = 100;
const polar = (r, deg) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
};
const R_OUT = 88; // 格子外緣
const R_IN = 38; // 格子內緣
const R_LABEL = 60;

// 只有一格（只剩一個人）：整個輪盤就是一圈環。用兩個圓加 evenodd 挖出中間（弧線的起點與終點相同畫不出整圈，所以各畫兩個半圓）
const ringPath = () => {
  const arc = (r) => `M${C - r} ${C}A${r} ${r} 0 1 1 ${C + r} ${C}A${r} ${r} 0 1 1 ${C - r} ${C}Z`;
  return arc(R_OUT) + arc(R_IN);
};

function slicePath(i, n) {
  if (n === 1) return ringPath();
  const a0 = (i * 360) / n;
  const a1 = ((i + 1) * 360) / n;
  const [x1, y1] = polar(R_OUT, a0);
  const [x2, y2] = polar(R_OUT, a1);
  const [x3, y3] = polar(R_IN, a1);
  const [x4, y4] = polar(R_IN, a0);
  const big = a1 - a0 > 180 ? 1 : 0;
  return `M${x1} ${y1}A${R_OUT} ${R_OUT} 0 ${big} 1 ${x2} ${y2}L${x3} ${y3}A${R_IN} ${R_IN} 0 ${big} 0 ${x4} ${y4}Z`;
}

// 三種顏色（橘、黑、米白，取自隊徽）依序輪流：第 i 格用 i % 3。每一格就是一個人，輪流給色讓相鄰格一定不同；
// 唯一的問題是接縫：最後一格如果剛好跟第一格同色（格數除以 3 餘 1），就改用「跟前一格、第一格都不同」的那一色
const colorOf = (i, n) => {
  if (i < n - 1 || n < 3 || i % 3 !== 0) return i % 3;
  return [1, 2].find((c) => c !== (i - 1) % 3) ?? 1;
};

const WheelFace = memo(function WheelFace({ pockets, hit }) {
  const n = pockets.length;
  const fs = n === 1 ? 17 : n <= 16 ? 10 : n <= 24 ? 8.6 : 7.2;
  const labels = n <= 36;
  const pocket = (p, i) => <path key={`p${i}`} d={slicePath(i, n)} fillRule="evenodd" className={`pk c${colorOf(i, n)}${hit === i ? ' hit' : ''}`} />;
  const label = (p, i) => (
    <text
      key={`l${i}`}
      x={C}
      y={C - R_LABEL}
      transform={`rotate(${((i + 0.5) * 360) / n} ${C} ${C}) rotate(-90 ${C} ${C - R_LABEL})`}
      fontSize={fs}
      className={`pl c${colorOf(i, n)}${hit === i ? ' hit' : ''}`}
      textAnchor="middle"
      dominantBaseline="central"
    >
      {Array.from(p.nick || p.name || '').slice(0, 4).join('')}
    </text>
  );
  // 停好之後，得主那格（連同字）放到最上層、從輪盤中心往外浮起放大（CSS .pop）。不能留在原本的順序裡，不然會被後面的鄰格蓋住
  const pop = hit >= 0;
  return (
    <svg viewBox="0 0 200 200" className="wheel-svg" aria-hidden="true">
      <circle cx={C} cy={C} r="99" className="w-rim" />
      <circle cx={C} cy={C} r="94.5" className="w-track" />
      {pockets.map((p, i) => (pop && i === hit ? null : pocket(p, i)))}
      {labels && pockets.map((p, i) => (pop && i === hit ? null : label(p, i)))}
      {pop && (
        <g className="pop" key={`k${hit}`}>
          {pocket(pockets[hit], hit)}
          {labels && label(pockets[hit], hit)}
        </g>
      )}
      <circle cx={C} cy={C} r={R_IN - 1} className="w-hub" />
      <circle cx={C} cy={C} r={R_IN - 9} className="w-hub2" />
      {[0, 45, 90, 135].map((a) => {
        const [x1, y1] = polar(R_IN - 9, a);
        const [x2, y2] = polar(R_IN - 9, a + 180);
        return <line key={a} x1={x1} y1={y1} x2={x2} y2={y2} className="w-spoke" />;
      })}
      <circle cx={C} cy={C} r="6" className="w-knob" />
    </svg>
  );
});

const reduceMotion = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
const rampOf = (t) => { const x = Math.min(1, t / SPIN_UP); return x * x * (3 - 2 * x); };

/**
 * 賭場輪盤：一人一格，輪盤順時針轉、球逆時針繞外圈，按「停」之後球落進得主那一格。球落在哪一格，那格的人就是得主（沒有指針）。
 * 動畫全在這個元件裡用 requestAnimationFrame 直接改 transform（不經過 React 重畫，轉動時才不會卡）。
 *
 *   pockets  輪盤上的格子（依順序一格一個人；人太少時同一個人會出現好幾格，見 spreadPockets）
 *   spinning 主持人按了「開抽」、還沒按「停」
 *   reveal   { key, id }：已經抽出得主（key 是得獎紀錄代號，id 是得主的 playerId）；還沒有就是 null
 *   onAim(i)  球落在（或經過）第 i 格時通知（轉得很快時最多約每 70 毫秒一次），給舞台下方顯示「球現在在誰那格」
 *   onSettled(key) 輪盤與球完全停下來、得主揭曉的那一刻（晚進來直接看到結果的人，掛上去就會立刻通知）
 *   hit      停好之後要突顯的格子（沒有就是 -1）
 */
function RouletteWheel({ pockets, spinning, reveal, onAim, onSettled, hit }) {
  const rotEl = useRef(null);
  const ballEl = useRef(null);
  const dotEl = useRef(null);
  const n = pockets.length;
  const cb = useRef({});
  cb.current = { onAim, onSettled };
  // 輪盤現在的狀態都放在 ref：mode = rest（不動）| spin（轉動中）| stop（減速中）| coast（取消這一輪、慢慢停）
  const st = useRef({
    w: 0, b: 0, r: R_TRACK, v: 0, mode: 'rest', t0: 0, plan: null, key: null, last: 0, aim: -1, emit: 0, raf: 0, n: 0,
  });
  const prev = useRef({ init: false, key: null });

  const paint = () => {
    const s = st.current;
    if (rotEl.current) rotEl.current.style.transform = `rotate(${s.w}deg)`;
    if (ballEl.current) ballEl.current.style.transform = `rotate(${s.b}deg)`;
    // 球的距離用百分比：球的邊長是輪盤的 6.5%（要讓人一眼看到它落在哪），半徑 r（占輪盤半徑的比例）= r × 50% ÷ 6.5% 個球身
    if (dotEl.current) dotEl.current.style.transform = `translateY(${-s.r * (5000 / 6.5)}%)`;
  };

  const loop = useRef(null);
  loop.current = (now) => {
    const s = st.current;
    const dt = Math.min(0.1, Math.max(0, (now - s.last) / 1000));
    s.last = now;
    if (s.mode === 'spin') {
      const ramp = rampOf(Math.max(0, now - s.t0) / 1000);
      s.v = SPIN_W * ramp;
      s.w += s.v * dt;
      s.b -= SPIN_B * ramp * dt;
      s.r += (R_TRACK - s.r) * Math.min(1, dt * 5); // 從格子裡回到外圈軌道
    } else if (s.mode === 'coast') {
      s.v *= Math.exp(-2.5 * dt);
      s.w += s.v * dt;
      s.b -= SPIN_B * (s.v / SPIN_W) * dt;
      s.r += (R_TRACK - s.r) * Math.min(1, dt * 5);
      if (s.v < 1) s.mode = 'rest';
    } else if (s.mode === 'stop') {
      const sec = Math.max(0, now - s.t0) / 1000;
      const k = Math.min(1, sec / s.plan.D);
      const p = stopAt(s.plan, k);
      s.w = p.w; s.b = p.b; s.r = p.r;
      s.v = k >= 1 ? 0 : (stopAt(s.plan, Math.min(1, k + 0.002)).w - p.w) / (0.002 * s.plan.D);
      if (k >= 1) {
        s.mode = 'rest';
        paint();
        cb.current.onAim?.(ballIndex(s.w, s.b, s.n));
        cb.current.onSettled?.(s.key);
        return;
      }
    }
    paint();
    // 球現在在誰那格。轉很快的時候限制通知的頻率（太快讀不出來，也省得一直重畫）
    if (s.n > 0) {
      const idx = ballIndex(s.w, s.b, s.n);
      if (idx !== s.aim && now - s.emit >= 70) {
        s.aim = idx; s.emit = now;
        cb.current.onAim?.(idx);
      }
    }
    if (s.mode === 'rest') return;
    s.raf = requestAnimationFrame(loop.current);
  };

  const run = (mode) => {
    const s = st.current;
    cancelAnimationFrame(s.raf);
    s.mode = mode;
    s.last = performance.now();
    s.raf = requestAnimationFrame(loop.current);
  };

  // 人數變了（下一輪少了一個人）：球在第幾格要重算
  useLayoutEffect(() => { st.current.n = n; st.current.aim = -1; }, [n]);

  // 依 props 切換狀態：開抽 → 轉；得主出現 → 減速停在那一格；其他 → 不動
  useLayoutEffect(() => {
    const s = st.current;
    const p = prev.current;
    const idx = reveal ? winnerPocket(pockets, reveal.id, reveal.key) : -1;
    const slow = reduceMotion();
    if (reveal && reveal.key !== p.key) {
      if (idx < 0 || n === 0) {
        // 得主不在輪盤上（人已被移出名單）：沒有地方可以停，直接揭曉
        p.key = reveal.key;
        cancelAnimationFrame(s.raf);
        s.mode = 'rest';
        cb.current.onSettled?.(reveal.key);
      } else if (!p.init || slow) {
        // 晚進來、或偏好減少動畫：不播，直接停在得主那格
        cancelAnimationFrame(s.raf);
        Object.assign(s, restAt(n, idx, reveal.key), { mode: 'rest', v: 0, key: reveal.key, n });
        p.key = reveal.key;
        paint();
        cb.current.onAim?.(idx);
        cb.current.onSettled?.(reveal.key);
      } else {
        // 現場：從現在的角度與速度開始減速。轉動時是每格都在動，但如果之前沒看到「開抽」（網路延遲），
        // 速度是 0，planStop 會用最低速度起跑
        p.key = reveal.key;
        s.key = reveal.key;
        s.n = n;
        s.plan = planStop({ w: s.w, b: s.b, v: s.mode === 'spin' || s.mode === 'stop' ? s.v : 0, n, idx, key: reveal.key });
        s.t0 = performance.now();
        run('stop');
      }
    } else if (!reveal && spinning && n > 0) {
      p.key = null;
      if (slow) {
        // 偏好減少動畫：輪盤不轉，名字慢慢換
        cancelAnimationFrame(s.raf);
        s.mode = 'rest';
      } else if (s.mode !== 'spin') {
        s.t0 = performance.now();
        run('spin');
      }
    } else if (!reveal) {
      p.key = null;
      if (s.mode === 'spin') run('coast'); // 取消這一輪：慢慢停下來
    }
    p.init = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spinning, reveal?.key, reveal?.id, n]);

  // 偏好減少動畫時，輪盤不轉，只每 0.7 秒換一次名字
  useEffect(() => {
    if (!spinning || reveal || n === 0 || !reduceMotion()) return undefined;
    const t = setInterval(() => cb.current.onAim?.(Math.floor(Math.random() * n)), 700);
    return () => clearInterval(t);
  }, [spinning, reveal, n]);

  // 第一次畫上去、與離開時
  useLayoutEffect(() => { paint(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // 離開時把動畫迴圈與狀態一起歸零。不能只 cancelAnimationFrame：React 的 StrictMode（開發模式）會在剛掛上時模擬一次
  // 「卸載再重掛」，如果只取消迴圈、mode 還留著 'spin'，重掛時上面的 effect 以為已經在轉、不再啟動，輪盤就卡在 0 度。
  // 預告畫面（選好獎項、還沒開抽）沒有輪盤，按「開抽」才掛上去，所以輪盤一出生就是 spinning，正好踩到（2026-12-31 隊長回報）
  useEffect(() => () => {
    const s = st.current;
    cancelAnimationFrame(s.raf);
    s.raf = 0;
    s.mode = 'rest';
    prev.current = { init: false, key: null };
  }, []);

  return (
    <div className={`wheel${hit >= 0 ? ' has-hit' : ''}`}>
      <div className="wheel-rot" ref={rotEl}><WheelFace pockets={pockets} hit={hit} /></div>
      <div className="wheel-ball" ref={ballEl}><i ref={dotEl} /></div>
    </div>
  );
}

export default memo(RouletteWheel);
