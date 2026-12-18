import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DRAW_PHASE } from '../lib/constants';
import { currentPrize, eligibleIds, prizeLeft, stageWinner, validWinners } from '../lib/draw';
import Avatar from './Avatar';
import FitText from './FitText';
import Sheet from './Sheet';
import { spreadPockets, winnerPocket } from '../lib/roulette';
import RouletteWheel from './RouletteWheel';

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

// 獎項圖的縮圖（舞台上方）。點一下放大看，大螢幕模式也一樣（疊在大螢幕上面）
function PrizeThumb({ src, name }) {
  const [zoom, setZoom] = useState(false);
  return (
    <>
      <button type="button" className="prize-thumb" onClick={() => setZoom(true)} aria-label={`放大看「${name}」的圖片`}>
        <img src={src} alt="" />
      </button>
      {zoom && (
        <Sheet label={name} onClose={() => setZoom(false)}>
          <h2>{name}</h2>
          <img className="bag-photo" src={src} alt={name} />
        </Sheet>
      )}
    </>
  );
}

/**
 * 抽獎舞台：黑底橘字的計分板風格，中間是輪盤。所有人看到的是同一份 draw 文件，管理者在抽獎頁另外有控制鈕。
 *
 * 同步的是結果、不是動畫：「開抽」時各手機各自讓輪盤轉；收到得主後各自減速、停在同一格（見 lib/roulette.js）。
 * 輪盤還沒停之前，得主的名字、彩帶、得獎名單都不能出現（資料裡已經有得主了，畫面要等）：
 * 輪盤停下的那一刻呼叫 onSettled(得獎紀錄代號)，頁面才把這筆放進得獎名單。
 */
export default function DrawStage({ draw, playerMap, prizePhotos, big = false, onSettled }) {
  const prize = currentPrize(draw);
  const prizePhoto = prize && prizePhotos?.get(prize.id);
  const winner = stageWinner(draw);
  const phase = draw.phase;
  const open = Boolean(draw.open);
  const spinning = open && phase === DRAW_PHASE.spinning;
  const revealKey = open && phase === DRAW_PHASE.revealed && winner ? winner.id : null;
  const won = winner && playerMap.get(winner.playerId);
  // 選好獎項、還沒開抽：先「預告」這個獎項（大圖、名稱、數量），不放輪盤；主持人按開抽才換成輪盤。
  // 只看文件裡的階段，所以每支手機、大螢幕同時切換，不用另外同步
  const teaser = open && Boolean(prize) && phase === DRAW_PHASE.idle && prizeLeft(draw, prize) > 0; // 已經抽完的獎項不預告

  // 輪盤上的人：現場名單裡還抽得到的人。一人限中一次時，剛抽出的得主已經不在「抽得到」裡了，要補回來，
  // 不然「開抽」時與「揭曉」時輪盤的格數不一樣、停的位置就對不上
  const players = useMemo(() => {
    const elig = new Set(eligibleIds(draw));
    return (draw.pool || [])
      .filter((id) => elig.has(id) || (revealKey && id === winner.playerId))
      .map((id) => playerMap.get(id))
      .filter(Boolean);
    // draw 每次更新都是新物件，但名單只跟這幾個欄位有關
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draw.pool, draw.winners, draw.oncePerPerson, revealKey, playerMap]);

  // 輪盤實際的格子：人太少時把名單重複排進去（只剩一個人也要像輪盤），見 lib/roulette.js
  const pockets = useMemo(() => spreadPockets(players), [players]);
  const [aimIdx, setAimIdx] = useState(-1); // 球現在落在（或經過）輪盤上的第幾格
  const [settledKey, setSettledKey] = useState(null); // 已經停好的那筆得獎紀錄
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;
  const settle = useCallback((key) => { setSettledKey(key); onSettledRef.current?.(key); }, []);
  const done = Boolean(revealKey) && settledKey === revealKey;
  const reveal = useMemo(() => (revealKey ? { key: revealKey, id: winner.playerId } : null), [revealKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const hit = done ? winnerPocket(pockets, winner.playerId, winner.id) : -1;
  const aim = pockets[aimIdx] || null;

  // 輪盤上一個人都沒有（得主已不在名單裡）就沒有東西可以轉，直接揭曉
  useEffect(() => { if (revealKey && players.length === 0) settle(revealKey); }, [revealKey, players.length, settle]);

  // 輪盤換了人（下一輪）之後，球在第幾格要重新從輪盤取，不能沿用上一輪的格子編號
  useEffect(() => { if (!revealKey) setAimIdx(-1); }, [players, revealKey]);

  // 還沒停好的那一筆不算進「已抽 N/M」，不然數字會先跳、等於提早劇透
  const hidden = revealKey && !done ? winner.id : null;
  const shown = prize ? validWinners(draw).filter((w) => w.prizeId === prize.id && w.id !== hidden).length : 0;

  let status; // 舞台下方的一行小字
  let info;
  if (!open) {
    const started = validWinners(draw).length > 0;
    info = <div className="draw-wait">{started ? '抽獎已結束' : '抽獎還沒開始'}</div>;
    status = started ? '下面是得獎名單' : '等主持人開始，這個畫面會自動更新';
  } else if (done && !won) {
    info = <div className="draw-name idle">？</div>;
    status = '得主已經不在名單裡了';
  } else if (done) {
    const showReal = Boolean(won.name) && won.name !== won.nick; // 沒有綽號時綽號就是全名，不要寫兩次
    info = (
      <div className="draw-win" key={winner.id}>
        <Avatar player={won} size={big ? 112 : 64} />
        <div className="draw-who">
          <FitText className="draw-name hit" text={won.nick} />
          <div className="draw-sub">
            {showReal && won.name}
            {won.number != null && <span className="num">{showReal ? '\u3000' : ''}#{won.number}</span>}
          </div>
        </div>
      </div>
    );
    status = `恭喜 ${won.nick} 抽中 ${prize ? prize.name : ''}`;
  } else if (spinning || revealKey) {
    // 轉動與減速中：顯示球現在在誰那格（每支手機各自算，不同步）。沒有背號時也佔一行，名字跳動時整個舞台才不會上下抖
    info = (
      <div className="draw-spin">
        <FitText className="draw-name spin" text={aim ? aim.nick : '…'} />
        <small className="num">{aim?.number != null ? `#${aim.number}` : '\u00a0'}</small>
      </div>
    );
    status = spinning ? '抽獎中…' : '輪盤慢下來了…';
  } else if (teaser) {
    const left = prizeLeft(draw, prize);
    info = (
      <div className="draw-teaser" key={prize.id}>
        <small>接下來要抽</small>
        <FitText className="draw-name" text={prize.name} />
        <div className="draw-sub">共 {prize.qty} 個{left < prize.qty && <>，還剩 <span className="num">{left}</span> 個</>}</div>
      </div>
    );
    status = '準備抽獎…';
  } else {
    info = <div className="draw-name idle">？</div>;
    status = !prize ? '等主持人選獎項' : '準備抽獎…';
  }

  return (
    <div className={`draw-stage${big ? ' big' : ''}${spinning || (revealKey && !done) ? ' is-spinning' : ''}`}>
      <div className="draw-prize">
        {prize && open ? (
          <>
            {prizePhoto && !teaser && <PrizeThumb src={prizePhoto} name={prize.name} />}
            <div className="prize-line">
              <span>獎項</span>
              <b>{prize.name}</b>
              <small className="num">{shown}/{prize.qty}</small>
            </div>
          </>
        ) : <span>{draw.title}</span>}
      </div>
      <div className="draw-main">
        {teaser && prizePhoto && <img className="teaser-pic" key={prize.id} src={prizePhoto} alt={prize.name} />}
        {open && !teaser && players.length > 0 && (
          <RouletteWheel pockets={pockets} spinning={spinning} reveal={reveal} hit={hit} onAim={setAimIdx} onSettled={settle} />
        )}
        <div className="draw-info">{info}</div>
      </div>
      <div className="draw-status">{status}</div>
      {/* 螢幕閱讀器只在結果出來時唸一次，轉動中指到的名字不唸 */}
      <div className="sr-only" aria-live="polite">{done && won ? `抽出 ${won.nick}` : ''}</div>
      {open && done && won && <Confetti seed={winner.id} />}
    </div>
  );
}
