import { useMemo, useState } from 'react';
import { pickDraftPlayer, resetDraft, startDraft, undoDraftPick } from '../lib/actions';
import { ATTEND_WEIGHT, DRAFT_STATUS } from '../lib/constants';
import { addDays, parseISO, toISO, todayISO } from '../lib/dates';
import { currentTurn, remainingIds, startProblem, teamById } from '../lib/draft';
import { POSITION_FILTERS } from '../lib/roster';
import { heldEvents } from '../lib/stats';
import { useAuth } from '../hooks/useAuth';
import { useAllAttended } from '../hooks/useEventAttendance';
import { useResyncOnResume, useWakeLock } from '../hooks/useDrawLive';
import { useLiveDoc } from '../hooks/useLiveDoc';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import Avatar from '../components/Avatar';
import DraftMoveSheet from '../components/DraftMoveSheet';
import DraftPoolSheet from '../components/DraftPoolSheet';
import DraftScreen from '../components/DraftScreen';
import DraftSheet from '../components/DraftSheet';
import DraftStage from '../components/DraftStage';
import DraftTeams from '../components/DraftTeams';
import FitText from '../components/FitText';

const ACTION_TIMEOUT = 10000; // 按下去超過這麼久沒有回應，就放開按鈕並提示（網路很差時請求可能一直卡著）
const TIMEOUT_MSG = '沒有收到伺服器的回應，網路可能不穩。先看畫面有沒有變，再決定要不要重按。';

// 主持人的操作：每個動作回傳寫入後的最新狀態，交給 onApplied，畫面先用這份（見 hooks/useLiveDoc）。
// 超時只是放開按鈕、不代表失敗；之後若成功，結果照樣套用、紅字收掉（同抽獎頁）
function useRun(onApplied) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(''); // 失敗的原因留在按鈕下面，不會像提示一下就消失
  async function run(fn, okMsg) {
    setBusy(true);
    setErr('');
    let timer;
    try {
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error(TIMEOUT_MSG), { code: 'timeout' })), ACTION_TIMEOUT);
      });
      const op = fn();
      op.then((result) => {
        if (result) onApplied(result);
        setErr((cur) => (cur === TIMEOUT_MSG ? '' : cur));
      }, () => {});
      await Promise.race([op, timeout]);
      if (okMsg) toast(okMsg);
    } catch (e) {
      console.error(e);
      setErr(e.code === 'timeout' ? e.message : `操作失敗：${e.message || e.code}`);
    } finally {
      clearTimeout(timer);
      setBusy(false);
    }
  }
  return { busy, err, run };
}

export default function DraftPage() {
  const { draft: live, draftSync, playerMap } = useTeamData();
  const { admin } = useAuth();
  const [screen, setScreen] = useState(false); // 大螢幕模式
  const [selected, setSelected] = useState(null); // 主持人點選、還沒送出的人
  useResyncOnResume();
  const { doc: draft, synced, waitedLong, status, setMine } = useLiveDoc(live, draftSync);
  useWakeLock(draft?.status === DRAFT_STATUS.live);

  if (draftSync.error) {
    return <><h2 className="page">分隊選秀</h2><div className="notice">選秀資料讀取失敗：{draftSync.error.code || draftSync.error.message}</div></>;
  }
  if (!synced) {
    return (
      <>
        <h2 className="page">分隊選秀</h2>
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
  if (!draft) {
    return (
      <>
        <h2 className="page">分隊選秀</h2>
        <div className="notice">目前沒有選秀。{admin ? '到「管理」的「分隊」新增。' : ''}</div>
      </>
    );
  }

  const live_ = draft.status === DRAFT_STATUS.live;
  const setup = draft.status === DRAFT_STATUS.setup;
  // 選到一半被別人選走（或撤銷、重來）就取消點選，不要停在一個選不了的人身上
  const sel = selected && remainingIds(draft).includes(selected) ? selected : null;

  return (
    <>
      <h2 className="page">{draft.title}</h2>
      <div className="sync-row">
        <div className={`sync ${status.ok ? 'on' : 'off'}`} role="status">{status.text}</div>
        <button className="btn small ghost" onClick={() => setScreen(true)}>大螢幕</button>
      </div>
      {screen && <DraftScreen draft={draft} playerMap={playerMap} onClose={() => setScreen(false)} />}
      <DraftStage draft={draft} playerMap={playerMap} />
      <DraftTeams draft={draft} playerMap={playerMap} />
      {/* 還沒開始時，「開始選秀」放在名單上面（名單很長，放下面要捲很久才找得到）；開始之後放下面（送出鈕固定在分頁列上方） */}
      {admin && setup && <DraftControls draft={draft} onApplied={setMine} />}
      {draft.status !== DRAFT_STATUS.done && (
        <DraftPool draft={draft} playerMap={playerMap} admin={admin} selected={sel} onSelect={setSelected} />
      )}
      {/* 送出鈕要放在長名單的後面：sticky 的 bottom 是「自然位置在畫面下方時黏在分頁列上方」，放在名單前面捲過去就看不到了 */}
      {admin && live_ && <DraftDock draft={draft} selected={sel} onClear={() => setSelected(null)} onApplied={setMine} />}
      {admin && !setup && <DraftControls draft={draft} onApplied={setMine} />}
      {!admin && <p className="hint">選秀由兩位隊長在現場挑人，這裡會自動同步，不用重新整理。</p>}
    </>
  );
}

// 主持人的送出鈕，固定在分頁列上方（同抽獎的主按鈕）：先點名單裡的球員，再按這顆才會送出，避免手滑選錯人
function DraftDock({ draft, selected, onClear, onApplied }) {
  const { me, playerMap } = useTeamData();
  const { busy, err, run } = useRun(onApplied);
  const turn = currentTurn(draft);
  if (!turn) return null;
  const team = teamById(draft, turn.teamId);
  const captain = playerMap.get(team?.captainId);
  const pick = selected && playerMap.get(selected);
  return (
    <div className="draw-dock">
      <button
        className="btn draw-go"
        disabled={!pick || busy}
        onClick={() => run(() => pickDraftPlayer(draft.id, pick.id, me.id).then((r) => { onClear(); return r; }))}
      >
        {/* 隊長名字或球員綽號很長時，標籤會比按鈕寬：用 FitText 縮字、不折行（折行會讓最後一個字單獨掉到第二行） */}
        <FitText className="dock-label" text={pick ? `${team.name}選 ${pick.nick}` : `輪到${team.name}（${captain?.nick ?? ''}）：請點球員`} />
      </button>
      {err && <div className="err" style={{ marginTop: 8 }}>{err}</div>}
    </div>
  );
}

// 近一年的出席（會到算 1、會遲到算 0.5），只給管理者看（隊長挑人的參考）：這個查詢要讀所有出席紀錄，不讓每支手機都跑
function useRecentAttendance(enabled) {
  const { events } = useTeamData();
  const { data } = useAllAttended(enabled);
  return useMemo(() => {
    const since = toISO(addDays(parseISO(todayISO()), -365));
    const held = heldEvents(events).filter((e) => e.date >= since);
    const ids = new Set(held.map((e) => e.id));
    const sum = new Map();
    for (const a of data) if (ids.has(a.eventId)) sum.set(a.playerId, (sum.get(a.playerId) || 0) + (ATTEND_WEIGHT[a.rsvp] ?? 0));
    return { held: held.length, of: (id) => sum.get(id) || 0 };
  }, [events, data]);
}

// 還沒被選的人（開始前是「選秀名單」）。管理者可以點選；依背號排，可以依守備位置篩選。
// 不放能力評分（沿用點將錄的原則），只放位置、經歷，管理者另外看得到近一年的出席
function DraftPool({ draft, playerMap, admin, selected, onSelect }) {
  const [filter, setFilter] = useState('全部');
  const canPick = admin && draft.status === DRAFT_STATUS.live;
  const recent = useRecentAttendance(admin);
  const all = (draft.status === DRAFT_STATUS.live ? remainingIds(draft) : draft.pool).map((id) => playerMap.get(id)).filter(Boolean);
  const list = all.filter(POSITION_FILTERS[filter]);

  const row = (p) => {
    const body = (
      <>
        <Avatar player={p} size={40} />
        <span className="who">
          <b>{p.nick}</b>
          <small>{p.name}{p.number != null ? `　#${p.number}` : ''}</small>
          <small className="meta">
            <span>{p.positions?.length ? p.positions.join('、') : '位置未填'}</span>
            {p.experience && <span>{p.experience}</span>}
            {admin && recent.held > 0 && <span>近一年出席 {recent.of(p.id)}/{recent.held}</span>}
          </small>
        </span>
        {canPick && selected === p.id && <span className="chip gather">已選取</span>}
      </>
    );
    return canPick
      ? <button type="button" className="dpool-row" key={p.id} aria-pressed={selected === p.id} onClick={() => onSelect(selected === p.id ? null : p.id)}>{body}</button>
      : <div className="dpool-row" key={p.id}>{body}</div>;
  };

  return (
    <>
      <h3 className="sec">{draft.status === DRAFT_STATUS.live ? '還沒被選的' : '選秀名單'}（{all.length} 人）</h3>
      <div className="filters pos" role="group" aria-label="依位置篩選">
        {Object.keys(POSITION_FILTERS).map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>
      <div className="card" style={{ padding: '4px 14px', marginTop: 8 }}>
        {list.map(row)}
        {list.length === 0 && <div className="hint" style={{ padding: '10px 0' }}>{all.length === 0 ? '沒有人了。' : '這個位置沒有人，換個篩選看看。'}</div>}
      </div>
    </>
  );
}

// 主持人的控制區：開始前設定、開始；進行中撤銷、重來；選完後補分隊
function DraftControls({ draft, onApplied }) {
  const { me } = useTeamData();
  const { busy, err, run } = useRun(onApplied);
  const [sheet, setSheet] = useState(null); // 'settings' | 'pool' | 'moves'
  const [first, setFirst] = useState(''); // 空字串＝隨機決定誰先選
  const problem = startProblem(draft);
  const setup = draft.status === DRAFT_STATUS.setup;
  const live = draft.status === DRAFT_STATUS.live;
  const done = draft.status === DRAFT_STATUS.done;

  const sheets = (
    <>
      {sheet === 'settings' && <DraftSheet draft={draft} onClose={() => setSheet(null)} onSaved={onApplied} />}
      {sheet === 'pool' && <DraftPoolSheet draft={draft} onClose={() => setSheet(null)} onSaved={onApplied} />}
      {sheet === 'moves' && <DraftMoveSheet draft={draft} byId={me.id} onClose={() => setSheet(null)} onApplied={onApplied} />}
    </>
  );

  const undo = () => run(() => undoDraftPick(draft.id), '已撤銷上一手');
  const reset = () => {
    if (confirm('重新來過？選秀紀錄與選完之後的調動會全部清除，兩隊的隊長與選秀名單保留。')) run(() => resetDraft(draft.id), '已清除，可以重新開始');
  };

  return (
    <div className="card draw-ctl">
      {setup && (
        <>
          <div className="field">
            <label>誰先選</label>
            <div className="chips" role="group" aria-label="誰先選">
              <button type="button" aria-pressed={first === ''} onClick={() => setFirst('')}>隨機決定</button>
              {draft.teams.map((t) => (
                <button type="button" key={t.id} aria-pressed={first === t.id} onClick={() => setFirst(t.id)}>{t.name}</button>
              ))}
            </div>
          </div>
          <button className="btn" disabled={Boolean(problem) || busy} onClick={() => run(() => startDraft(draft.id, first || null), '選秀開始')}>開始選秀</button>
          {problem && <p className="hint">{problem}</p>}
          <p className="hint">按下後，所有人的首頁會出現「選秀進行中」的入口，點進來就能同步看。開始後不能再改隊長與名單。</p>
          <div className="row2" style={{ marginTop: 10 }}>
            <button className="btn small ghost" onClick={() => setSheet('settings')}>選秀設定</button>
            <button className="btn small ghost" onClick={() => setSheet('pool')}>選秀名單（{draft.pool.length} 人）</button>
          </div>
        </>
      )}
      {live && <p className="hint" style={{ marginTop: 0 }}>點一位球員，再按固定在畫面下方的大按鈕才會送出。選錯了可以撤銷上一手。剩最後一位時不用選，會自動分配。</p>}
      {done && (
        <>
          <p className="hint" style={{ marginTop: 0 }}>選秀完成，大家在「分隊」頁籤看得到兩隊名單。新加入、當天沒到的人，在這裡補分隊或調隊。</p>
          <button className="btn" style={{ marginTop: 10 }} onClick={() => setSheet('moves')}>補分隊／調隊</button>
        </>
      )}
      {(live || done) && (
        <div className="row2" style={{ marginTop: 10 }}>
          <button className="btn small ghost" disabled={busy || !draft.picks.length || draft.moves.length > 0} onClick={undo}>撤銷上一手</button>
          <button className="btn small ghost" disabled={busy} onClick={reset}>重新來過</button>
        </div>
      )}
      {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
      {sheets}
    </div>
  );
}
