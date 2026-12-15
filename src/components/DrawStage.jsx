import { useEffect, useMemo, useState } from 'react';
import { DRAW_PHASE } from '../lib/constants';
import { currentPrize, drawnCount, eligibleIds, stageWinner, validWinners } from '../lib/draw';
import Avatar from './Avatar';

const CONFETTI_COLORS = ['#FF9A3C', '#FFD166', '#F3EDE3', '#E8741E', '#6FCF7A'];

// 彩帶：純 CSS 動畫，每次揭曉（seed 是得獎紀錄的代號）重新隨機一份。動作減少的偏好設定下整個不顯示（見 app.css）
function Confetti({ seed }) {
  const bits = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.5,
    dur: 1.8 + Math.random() * 1.4,
    rot: 360 + Math.random() * 540,
    w: 6 + Math.random() * 6,
    color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  })), [seed]);
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, width: b.w, height: b.w * 1.6, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, '--rot': `${b.rot}deg` }} />
      ))}
    </div>
  );
}

// 抽獎中：每支手機各自在名單裡隨機跳名字（動畫不跨手機同步，只有「開抽」與「揭曉」兩個時間點是同步的）。
// 偏好減少動畫的人改成慢慢換，不要一直閃
function useShuffle(players, active) {
  const [i, setI] = useState(0);
  const n = players.length;
  useEffect(() => {
    if (!active || n === 0) return undefined;
    const slow = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = setInterval(() => setI((k) => (n > 1 ? (k + 1 + Math.floor(Math.random() * (n - 1))) % n : 0)), slow ? 700 : 70);
    return () => clearInterval(t);
  }, [active, n]);
  return players[i % Math.max(n, 1)] || null;
}

/** 抽獎舞台：黑底橘字的計分板風格。所有人看到的是同一份 draw 文件，管理者在抽獎頁另外有控制鈕。 */
export default function DrawStage({ draw, playerMap, big = false }) {
  const prize = currentPrize(draw);
  const winner = stageWinner(draw);
  const phase = draw.phase;
  const spinning = draw.open && phase === DRAW_PHASE.spinning;
  const pool = useMemo(
    () => eligibleIds(draw).map((id) => playerMap.get(id)).filter(Boolean),
    // draw 每次更新都是新物件，但名單只跟這幾個欄位有關
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [draw.pool, draw.winners, draw.oncePerPerson, playerMap]
  );
  const flicker = useShuffle(pool, spinning);
  const won = winner && playerMap.get(winner.playerId);

  let status; // 舞台下方的一行小字
  let main;
  if (!draw.open) {
    const started = validWinners(draw).length > 0;
    main = <div className="draw-wait">{started ? '抽獎已結束' : '抽獎還沒開始'}</div>;
    status = started ? '下面是得獎名單' : '等主持人開始，這個畫面會自動更新';
  } else if (spinning) {
    main = (
      <div className="draw-name spin">
        {flicker ? flicker.nick : '…'}
        {/* 沒有背號時也佔一行，名字跳動時整個舞台才不會上下抖 */}
        <small className="num">{flicker?.number != null ? `#${flicker.number}` : '\u00a0'}</small>
      </div>
    );
    status = '抽獎中…';
  } else if (phase === DRAW_PHASE.revealed && won) {
    main = (
      <div className="draw-win" key={winner.id}>
        <Avatar player={won} size={big ? 128 : 96} />
        <div className="draw-name hit">{won.nick}</div>
        <div className="draw-sub">{won.name}{won.number != null && <span className="num">　#{won.number}</span>}</div>
      </div>
    );
    status = `恭喜 ${won.nick} 抽中 ${prize ? prize.name : ''}`;
  } else {
    main = <div className="draw-name idle">？</div>;
    status = !prize ? '等主持人選獎項' : '準備抽獎…';
  }

  return (
    <div className={`draw-stage${big ? ' big' : ''}${spinning ? ' is-spinning' : ''}`}>
      <div className="draw-prize">
        {prize && draw.open ? (
          <>
            <span>獎項</span>
            <b>{prize.name}</b>
            <small className="num">{drawnCount(draw, prize.id)}/{prize.qty}</small>
          </>
        ) : <span>{draw.title}</span>}
      </div>
      <div className="draw-main">{main}</div>
      <div className="draw-status">{status}</div>
      {/* 螢幕閱讀器只在結果出來時唸一次，抽獎中跳動的名字不唸 */}
      <div className="sr-only" aria-live="polite">{phase === DRAW_PHASE.revealed && won ? `抽出 ${won.nick}` : ''}</div>
      {draw.open && phase === DRAW_PHASE.revealed && won && <Confetti seed={winner.id} />}
    </div>
  );
}
