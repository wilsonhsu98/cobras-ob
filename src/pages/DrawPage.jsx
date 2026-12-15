import { useEffect, useRef, useState } from 'react';
import {
  cancelDraw, selectDrawPrize, setDrawOpen, startDraw, stopDraw, voidDrawWinner,
} from '../lib/actions';
import { DRAW_PHASE } from '../lib/constants';
import { drawnCount, eligibleIds, prizeLeft, startProblem, validWinners } from '../lib/draw';
import { useAuth } from '../hooks/useAuth';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import Avatar from '../components/Avatar';
import DrawPoolSheet from '../components/DrawPoolSheet';
import DrawScreen from '../components/DrawScreen';
import DrawSheet from '../components/DrawSheet';
import DrawStage from '../components/DrawStage';
import RowMenu from '../components/RowMenu';

// active 開始後過了 ms 毫秒才回 true；active 變 false 就歸零
function useAfter(active, ms) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!active) { setOk(false); return undefined; }
    const t = setTimeout(() => setOk(true), ms);
    return () => clearTimeout(t);
  }, [active, ms]);
  return ok;
}

export default function DrawPage() {
  const { draw, drawSync, playerMap } = useTeamData();
  const { admin } = useAuth();
  const [screen, setScreen] = useState(false); // 大螢幕模式

  // 伺服器確認過至少一次才顯示內容。只看 loading 擋不住：快取裡若有上一輪的文件，Firestore 會立刻交出它，
  // 那會是上一輪的舊結果（例如上次的得主）。確認過之後若連線又斷了，就保留最後的畫面、另外標示「連線中斷」，不要整個換成「同步中」
  const synced = useRef(false);
  if (!drawSync.loading && !drawSync.fromCache) synced.current = true;
  const waitedLong = useAfter(!synced.current && !drawSync.error, 8000);

  if (drawSync.error) {
    return <><h2 className="page">尾牙抽獎</h2><div className="notice">抽獎資料讀取失敗：{drawSync.error.code || drawSync.error.message}</div></>;
  }
  if (!synced.current) {
    return (
      <>
        <h2 className="page">尾牙抽獎</h2>
        <div className="notice">同步中…</div>
        {waitedLong && (
          <div className="notice">
            網路好像不太穩，還在嘗試連線。可以先看大螢幕，或重新整理試試。
            <button className="btn small ghost" onClick={() => location.reload()}>重新整理</button>
          </div>
        )}
      </>
    );
  }
  if (!draw) {
    return (
      <>
        <h2 className="page">尾牙抽獎</h2>
        <div className="notice">目前沒有抽獎。{admin ? '到「管理」的「抽獎」新增。' : ''}</div>
      </>
    );
  }

  const online = !drawSync.fromCache;
  return (
    <>
      <h2 className="page">{draw.title}</h2>
      <div className="sync-row">
        <div className={`sync ${online ? 'on' : 'off'}`} role="status">
          {online ? '● 即時同步中' : '○ 連線中斷，畫面可能不是最新的'}
        </div>
        <button className="btn small ghost" onClick={() => setScreen(true)}>大螢幕</button>
      </div>
      <DrawStage draw={draw} playerMap={playerMap} />
      {screen && <DrawScreen draw={draw} onClose={() => setScreen(false)} />}
      {admin && <DrawControls draw={draw} />}
      <WinnerList draw={draw} admin={admin} />
    </>
  );
}

// 主持人的控制區（只有管理者看得到）：開放、選獎項、開抽、停、作廢重抽、結束
function DrawControls({ draw }) {
  const { me } = useTeamData();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(null); // 'prizes' | 'pool'
  const spinning = draw.phase === DRAW_PHASE.spinning;
  // 剛開抽的 1.5 秒內不能按「停」：同一個位置的按鈕從「開抽」變成「停」，手滑連按兩下就直接停了
  const canStop = useAfter(spinning, 1500);
  const problem = startProblem(draw);
  const left = eligibleIds(draw).length;

  async function run(fn, okMsg) {
    setBusy(true);
    try {
      await fn();
      if (okMsg) toast(okMsg);
    } catch (e) {
      console.error(e);
      toast(`操作失敗：${e.code || e.message}`);
    } finally {
      setBusy(false);
    }
  }

  if (!draw.open) {
    return (
      <div className="card draw-ctl">
        <button className="btn" disabled={busy} onClick={() => run(() => setDrawOpen(draw.id, true))}>開始抽獎</button>
        <p className="hint">按下後，所有人的首頁會出現「抽獎進行中」的入口，點進來就能同步看抽獎。</p>
        <div className="row2" style={{ marginTop: 10 }}>
          <button className="btn small ghost" onClick={() => setSheet('prizes')}>獎項設定</button>
          <button className="btn small ghost" onClick={() => setSheet('pool')}>現場名單（{draw.pool.length} 人）</button>
        </div>
        {sheet === 'prizes' && <DrawSheet draw={draw} onClose={() => setSheet(null)} />}
        {sheet === 'pool' && <DrawPoolSheet draw={draw} onClose={() => setSheet(null)} />}
      </div>
    );
  }

  return (
    <div className="card draw-ctl">
      <div className="field">
        <label>要抽的獎項</label>
        <div className="chips" role="group" aria-label="要抽的獎項">
          {draw.prizes.map((p) => {
            const rest = prizeLeft(draw, p);
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={draw.prizeId === p.id}
                disabled={spinning || busy}
                className={rest === 0 ? 'done' : ''}
                onClick={() => draw.prizeId !== p.id && run(() => selectDrawPrize(draw.id, p.id))}
              >
                {p.name}　{rest === 0 ? '已抽完' : `剩 ${rest}`}
              </button>
            );
          })}
        </div>
      </div>

      {spinning ? (
        <>
          <button className="btn draw-go" disabled={!canStop || busy} onClick={() => run(() => stopDraw(draw.id, me.id))}>
            停！揭曉得主
          </button>
          <button className="btn small ghost" style={{ marginTop: 10 }} disabled={busy} onClick={() => run(() => cancelDraw(draw.id), '已取消這一輪')}>
            取消這一輪
          </button>
        </>
      ) : (
        <>
          <button className="btn draw-go" disabled={Boolean(problem) || busy} onClick={() => run(() => startDraw(draw.id))}>
            {draw.phase === DRAW_PHASE.revealed ? '抽下一位' : '開抽'}
          </button>
          {problem && <p className="hint">{problem}</p>}
          {draw.phase === DRAW_PHASE.revealed && draw.winnerEntryId && (
            <button
              className="btn small danger"
              style={{ marginTop: 10 }}
              disabled={busy}
              onClick={() => { if (confirm('得主不在場？這筆會作廢、並把他移出現場名單，這個獎項可以再抽一位。')) run(() => voidDrawWinner(draw.id, draw.winnerEntryId), '已作廢，可以再抽'); }}
            >
              得主不在場，作廢重抽
            </button>
          )}
        </>
      )}

      <p className="hint">現場名單還有 {left} 人可抽{draw.oncePerPerson ? '（一人限中一次）' : ''}。</p>
      <div className="row2" style={{ marginTop: 10 }}>
        <button className="btn small ghost" disabled={spinning} onClick={() => setSheet('prizes')}>獎項設定</button>
        <button className="btn small ghost" disabled={spinning} onClick={() => setSheet('pool')}>現場名單（{draw.pool.length} 人）</button>
      </div>
      <button
        className="btn small ghost"
        style={{ marginTop: 10 }}
        disabled={spinning || busy}
        onClick={() => { if (confirm('結束抽獎？首頁的入口會消失，大家仍可以在這個頁面看得獎名單。')) run(() => setDrawOpen(draw.id, false), '已結束抽獎'); }}
      >
        結束抽獎
      </button>
      {sheet === 'prizes' && <DrawSheet draw={draw} onClose={() => setSheet(null)} />}
      {sheet === 'pool' && <DrawPoolSheet draw={draw} onClose={() => setSheet(null)} />}
    </div>
  );
}

// 得獎名單：依獎項順序，每個獎項列出已經抽出的人。作廢的不顯示（文件裡仍留著當紀錄）
function WinnerList({ draw, admin }) {
  const { playerMap } = useTeamData();
  const toast = useToast();
  const winners = validWinners(draw);

  async function voidOne(w, nick) {
    if (!confirm(`作廢 ${nick} 的得獎？他會被移出現場名單，這個獎項可以再抽一位。`)) return;
    try { await voidDrawWinner(draw.id, w.id); toast('已作廢，可以再抽'); } catch (e) { console.error(e); toast(`操作失敗：${e.code || e.message}`); }
  }

  return (
    <>
      <h3 className="sec">得獎名單（{winners.length} 位）</h3>
      <div className="card">
        {draw.prizes.map((p) => {
          const list = winners.filter((w) => w.prizeId === p.id);
          return (
            <div className="win-group" key={p.id}>
              <div className="win-head"><b>{p.name}</b><span className="num">{drawnCount(draw, p.id)}/{p.qty}</span></div>
              {list.length === 0 && <div className="hint win-none">尚未抽出</div>}
              {list.map((w) => {
                const pl = playerMap.get(w.playerId);
                return (
                  <div className="win-row" key={w.id}>
                    {pl ? <Avatar player={pl} size={36} /> : <span className="avatar-gap" />}
                    <span className="who"><b>{pl?.nick ?? '（已移除）'}</b>{pl && <small>{pl.name}{pl.number != null ? `　#${pl.number}` : ''}</small>}</span>
                    {admin && draw.phase !== DRAW_PHASE.spinning && (
                      <RowMenu title={`${pl?.nick ?? ''} 的得獎`} actions={[{ label: '得主不在場，作廢', danger: true, onSelect: () => voidOne(w, pl?.nick ?? '') }]} />
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      {!admin && <p className="hint">抽獎畫面由主持人操作，這裡會自動同步，不用重新整理。</p>}
    </>
  );
}
