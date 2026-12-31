import { useEffect, useRef, useState } from 'react';
import {
  cancelDraw, selectDrawPrize, setDrawOpen, startDraw, stopDraw, voidDrawWinner,
} from '../lib/actions';
import { DRAW_PHASE } from '../lib/constants';
import { resyncFirestore } from '../lib/firebase';
import {
  currentPrize, drawnCount, eligibleIds, nextPrize, prizeLeft, startProblem, validWinners,
} from '../lib/draw';
import { useAuth } from '../hooks/useAuth';
import { useResyncOnResume, useWakeLock } from '../hooks/useDrawLive';
import { usePrizePhotos } from '../hooks/usePrizePhotos';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import Avatar from '../components/Avatar';
import DrawPoolSheet from '../components/DrawPoolSheet';
import DrawScreen from '../components/DrawScreen';
import DrawSheet from '../components/DrawSheet';
import DrawStage from '../components/DrawStage';
import FitText from '../components/FitText';
import RowMenu from '../components/RowMenu';

const ACTION_TIMEOUT = 10000; // 按下去超過這麼久沒有回應，就放開按鈕並提示（網路很差時請求可能一直卡著）
const TIMEOUT_MSG = '沒有收到伺服器的回應，網路可能不穩。先看畫面有沒有變，再決定要不要重按。';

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
  const { draw: live, drawSync, playerMap } = useTeamData();
  const { admin } = useAuth();
  const [screen, setScreen] = useState(false); // 大螢幕模式
  // 主持人自己最近一次操作後的完整狀態（含 rev）。畫面不能只靠即時監聽看到自己的操作：
  // 操作（transaction）走獨立的請求，手機在公司 Wi-Fi、鎖螢幕或切背景回來後，即時連線常會卡住，
  // 操作其實成功了（別台裝置看得到）、這支手機卻不會變，看起來就是「按了沒反應」（見 actions.js 的 mutateDraw）
  const [mine, setMine] = useState(null);

  useResyncOnResume();
  const prizePhotos = usePrizePhotos(live?.id); // 獎項圖（裝飾，載入慢就先沒有圖）

  // 伺服器確認過至少一次才顯示內容。只看 loading 擋不住：快取裡若有上一輪的文件，Firestore 會立刻交出它，
  // 那會是上一輪的舊結果（例如上次的得主）。確認過之後若連線又斷了，就保留最後的畫面、另外標示「連線中斷」，不要整個換成「同步中」
  const synced = useRef(false);
  if (!drawSync.loading && !drawSync.fromCache) synced.current = true;
  const waitedLong = useAfter(!synced.current && !drawSync.error, 8000);
  const online = !drawSync.fromCache;
  const offlineLong = useAfter(!online, 2500); // 回到畫面時會主動重連，短暫的中斷不用嚇人

  // 自己的操作比監聽到的新（監聽還沒追上）→ 先用自己的。超過 3 秒還沒追上，就主動重連，之後每 6 秒再試
  const ahead = Boolean(mine && live && mine.id === live.id && mine.rev > (live.rev ?? 0));
  const draw = ahead ? { title: '', prizes: [], pool: [], winners: [], ...mine } : live;
  const aheadLong = useAfter(ahead, 3000);
  useEffect(() => {
    if (!aheadLong) return undefined;
    resyncFirestore();
    const t = setInterval(resyncFirestore, 6000);
    return () => clearInterval(t);
  }, [aheadLong]);

  useWakeLock(Boolean(draw?.open));

  // 輪盤還沒停下來之前，資料裡的得主已經在了：得獎名單、「已抽 N/M」都要等輪盤停了才算，不然會提早劇透。
  // 舞台（輪盤）停好時通知這裡；萬一一直沒通知（例如分頁在背景），9 秒後直接放行
  const [settledId, setSettledId] = useState(null);
  const unsettled = Boolean(draw?.open && draw.phase === DRAW_PHASE.revealed && draw.winnerEntryId && settledId !== draw.winnerEntryId);
  const stuck = useAfter(unsettled, 9000);
  const stopping = unsettled && !stuck;
  const listDraw = stopping ? { ...draw, winners: draw.winners.filter((w) => w.id !== draw.winnerEntryId) } : draw;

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

  const status = ahead && aheadLong
    ? { ok: false, text: '○ 剛才的操作已送出，正在跟伺服器重新對齊…' }
    : !online && offlineLong
      ? { ok: false, text: '○ 連線中斷，畫面可能不是最新的' }
      : { ok: true, text: '● 即時同步中' };
  return (
    <>
      <h2 className="page">{draw.title}</h2>
      <div className="sync-row">
        <div className={`sync ${status.ok ? 'on' : 'off'}`} role="status">{status.text}</div>
        <button className="btn small ghost" onClick={() => setScreen(true)}>大螢幕</button>
      </div>
      {/* 開著大螢幕時，這裡的輪盤先收起來（兩個輪盤同時轉很耗電，大螢幕蓋住了也看不到） */}
      {screen
        ? <DrawScreen draw={draw} prizePhotos={prizePhotos} onClose={() => setScreen(false)} onSettled={setSettledId} />
        : <DrawStage draw={draw} playerMap={playerMap} prizePhotos={prizePhotos} onSettled={setSettledId} />}
      {/* 主持人的主按鈕要放在整頁最後面，才會一路固定在分頁列上方（見 DrawControls 的 children） */}
      {admin
        ? <DrawControls draw={draw} stopping={stopping} onApplied={setMine}><WinnerList draw={listDraw} admin={admin} onApplied={setMine} /></DrawControls>
        : <WinnerList draw={listDraw} admin={admin} onApplied={setMine} />}
    </>
  );
}

// 主持人的控制區（只有管理者看得到）：開放、選獎項、開抽、停、作廢重抽、結束。
// 每個動作回傳寫入後的最新狀態，交給 onApplied，畫面先用這份（見 DrawPage）
function DrawControls({ draw, stopping, onApplied, children }) {
  const { me } = useTeamData();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(''); // 失敗的原因留在按鈕下面，不會像提示一下就消失
  const [sheet, setSheet] = useState(null); // 'prizes' | 'pool'
  const spinning = draw.phase === DRAW_PHASE.spinning;
  // 剛開抽的 1.5 秒內不能按「停」：同一個位置的按鈕從「開抽」變成「停」，手滑連按兩下就直接停了。
  // 這段時間按鈕寫「抽獎中…」，變成「停！揭曉得主」才是可以按了，不要讓人以為壞掉
  const canStop = useAfter(spinning, 1500);
  const problem = startProblem(draw);
  const left = eligibleIds(draw).length;
  const prize = currentPrize(draw);
  const exhausted = Boolean(prize) && prizeLeft(draw, prize) <= 0;
  const allDone = draw.prizes.length > 0 && draw.prizes.every((p) => prizeLeft(draw, p) <= 0);
  const next = exhausted ? nextPrize(draw) : null; // 目前這個獎項抽完了，接下來要抽的

  async function run(fn, okMsg) {
    setBusy(true);
    setErr('');
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(TIMEOUT_MSG), { code: 'timeout' })), ACTION_TIMEOUT);
      });
      const op = fn();
      // 就算超過時間才成功，結果也要套用到畫面（超時只是放開按鈕、不代表操作失敗），並把「沒有收到回應」的提示收掉
      op.then((result) => {
        if (result) onApplied(result);
        setErr((cur) => (cur === TIMEOUT_MSG ? '' : cur));
      }, () => {});
      await Promise.race([op, timeout]);
      if (okMsg) toast(okMsg);
    } catch (e) {
      console.error(e);
      setErr(e.code === 'timeout' ? e.message : `操作失敗：${e.code || e.message}`);
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }

  const sheets = (
    <>
      {sheet === 'prizes' && <DrawSheet draw={draw} onClose={() => setSheet(null)} onSaved={onApplied} />}
      {sheet === 'pool' && <DrawPoolSheet draw={draw} onClose={() => setSheet(null)} />}
    </>
  );

  if (!draw.open) {
    return (
      <>
      <div className="card draw-ctl">
        <button className="btn" disabled={busy} onClick={() => run(() => setDrawOpen(draw.id, true))}>開始抽獎</button>
        {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
        <p className="hint">按下後，所有人的首頁會出現「抽獎進行中」的入口，點進來就能同步看抽獎。</p>
        <div className="row2" style={{ marginTop: 10 }}>
          <button className="btn small ghost" onClick={() => setSheet('prizes')}>獎項設定</button>
          <button className="btn small ghost" onClick={() => setSheet('pool')}>現場名單（{draw.pool.length} 人）</button>
        </div>
        {sheets}
      </div>
      {children}
      </>
    );
  }

  // 主按鈕（開抽／停／換下一個獎項）獨立成一條，手機上固定在分頁列上方：輪盤很高，不固定的話要往下捲才按得到，
  // 捲下去又看不到輪盤。其他設定留在下面的卡片
  let main;
  if (spinning) {
    main = (
      <button className="btn draw-go" disabled={!canStop || busy} onClick={() => run(() => stopDraw(draw.id, me.id))}>
        <FitText className="dock-label" text={canStop ? '停！揭曉得主' : '抽獎中…'} />
      </button>
    );
  } else if (next) {
    // 這個獎項抽完了：按鈕直接變成「換下一個獎項」，不要留一顆灰掉的「抽下一位」讓人按不動
    main = (
      <button className="btn draw-go" disabled={busy || stopping} onClick={() => run(() => selectDrawPrize(draw.id, next.id))}>
        {/* 獎項名稱可能很長（「體育用品券 1000 元」）：標籤放不下就縮字、不折行，同選秀頁的送出鈕 */}
        <FitText className="dock-label" text={stopping ? '輪盤轉動中…' : `換下一個獎項：${next.name}`} />
      </button>
    );
  } else {
    main = (
      <button className="btn draw-go" disabled={allDone || Boolean(problem) || busy || stopping} onClick={() => run(() => startDraw(draw.id))}>
        <FitText className="dock-label" text={allDone ? '獎項都抽完了' : stopping ? '輪盤轉動中…' : draw.phase === DRAW_PHASE.revealed ? '抽下一位' : '開抽'} />
      </button>
    );
  }

  // 順序：控制卡片 → 得獎名單 → 主按鈕。position: sticky; bottom 只在「元素原本的位置落在畫面下方」時才會固定住，
  // 放在輪盤正下方的話，往下捲到選獎項的按鈕或得獎名單時它就跟著捲走了；放在整頁最後面，從頁首到頁尾都固定在分頁列上方（選秀頁同樣做法）
  return (
    <>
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

        {spinning && (
          <button className="btn small ghost" disabled={busy} onClick={() => run(() => cancelDraw(draw.id), '已取消這一輪')}>
            取消這一輪
          </button>
        )}
        {!spinning && problem && !next && <p className="hint">{allDone ? '所有獎項都抽完了。' : problem}</p>}
        {!spinning && draw.phase === DRAW_PHASE.revealed && draw.winnerEntryId && !stopping && (
          <button
            className="btn small danger"
            disabled={busy}
            onClick={() => { if (confirm('得主不在場？這筆會作廢、並把他移出現場名單，這個獎項可以再抽一位。')) run(() => voidDrawWinner(draw.id, draw.winnerEntryId), '已作廢，可以再抽'); }}
          >
            得主不在場，作廢重抽
          </button>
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
        {sheets}
      </div>
      {children}
      <div className="draw-dock">
        {main}
        {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
      </div>
    </>
  );
}

// 得獎名單：依獎項順序，每個獎項列出已經抽出的人。作廢的不顯示（文件裡仍留著當紀錄）
function WinnerList({ draw, admin, onApplied }) {
  const { playerMap } = useTeamData();
  const toast = useToast();
  const winners = validWinners(draw);

  async function voidOne(w, nick) {
    if (!confirm(`作廢 ${nick} 的得獎？他會被移出現場名單，這個獎項可以再抽一位。`)) return;
    try {
      const next = await voidDrawWinner(draw.id, w.id);
      if (next) onApplied(next);
      toast('已作廢，可以再抽');
    } catch (e) { console.error(e); toast(`操作失敗：${e.code || e.message}`); }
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
