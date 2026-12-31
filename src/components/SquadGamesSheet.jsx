import { useState } from 'react';
import { addSquadGame, deleteSquadGame, updateSquadGame } from '../lib/actions';
import { dowLabel, md, todayISO } from '../lib/dates';
import { orderedTeams } from '../lib/draft';
import { SQUAD_KINDS, gameProblem, gameResult, kindLabel, sortGames } from '../lib/squad';
import { useToast } from '../hooks/useToast';
import Sheet from './Sheet';

const toScore = (v) => (/^\d{1,3}$/.test(v.trim()) ? Number(v) : NaN);

/**
 * 輸入分隊戰績（管理者）：一場一筆，日期、棒球或壘球、兩隊得分。跟賽程活動無關，同一天可以輸入好幾場。
 * 上面是輸入表單（新增或修改），下面是已輸入的每一場，點一場就把它帶進表單修改或刪除。
 */
export default function SquadGamesSheet({ draft, byId, onClose }) {
  const toast = useToast();
  const [a, b] = orderedTeams(draft); // 先選的那隊放左邊，跟分隊頁的計分板一致
  // 自己剛存的那份先用（即時連線卡住時，列表才不會停在舊的，見 actions.js 的 mutateDoc）；監聽追上之後就用監聽的
  const [mine, setMine] = useState(null);
  const cur = mine && (mine.rev ?? 0) > (draft.rev ?? 0) ? mine : draft;
  const games = sortGames(cur.games);

  const [editId, setEditId] = useState(null); // null＝新增
  const [date, setDate] = useState(todayISO());
  const [kind, setKind] = useState(SQUAD_KINDS[0].key);
  const [va, setVa] = useState('');
  const [vb, setVb] = useState('');
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const form = () => ({ date, kind, scores: { [a.id]: toScore(va), [b.id]: toScore(vb) } });

  function pick(game) {
    setEditId(game.id);
    setDate(game.date);
    setKind(game.kind);
    setVa(String(game.scores[a.id] ?? ''));
    setVb(String(game.scores[b.id] ?? ''));
    setErr('');
  }
  const clear = () => { setEditId(null); setVa(''); setVb(''); setErr(''); }; // 日期與球種留著，連續輸入同一天的比賽不用重選

  async function run(fn, okMsg) {
    setSaving(true);
    setErr('');
    try {
      const next = await fn();
      if (next) setMine(next);
      toast(okMsg);
      return true;
    } catch (e) {
      console.error(e);
      setErr(`儲存失敗：${e.message || e.code}`);
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    const game = form();
    const problem = gameProblem(cur, game);
    if (problem) return setErr(problem);
    const ok = editId
      ? await run(() => updateSquadGame(draft.id, editId, game), '已修改這場')
      : await run(() => addSquadGame(draft.id, game, byId), '已新增這場');
    if (ok) clear();
    return undefined;
  }

  async function remove() {
    if (!confirm('刪除這場的戰績？刪除後無法復原。')) return;
    if (await run(() => deleteSquadGame(draft.id, editId), '已刪除這場')) clear();
  }

  return (
    <Sheet label="輸入分隊戰績" onClose={onClose}>
      <h2>分隊戰績</h2>
      <p className="hint" style={{ marginTop: -6 }}>{draft.title}（{a.name} vs {b.name}）。一場一筆，同一天打兩場就輸入兩次。</p>

      <div className="card">
        <h3 className="sec" style={{ margin: '0 0 8px' }}>{editId ? '修改這場' : '新增一場'}</h3>
        <div className="field">
          <label htmlFor="sg-date">比賽日期</label>
          <input id="sg-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </div>
        <div className="field">
          <label id="sg-kind-l">球種</label>
          <div className="chips" role="group" aria-labelledby="sg-kind-l">
            {SQUAD_KINDS.map((k) => (
              <button key={k.key} type="button" aria-pressed={kind === k.key} onClick={() => setKind(k.key)}>{k.label}</button>
            ))}
          </div>
        </div>
        <div className="row2">
          <div className="field">
            <label htmlFor="sg-a">{a.name} 得分</label>
            <input id="sg-a" inputMode="numeric" value={va} onChange={(e) => setVa(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="sg-b">{b.name} 得分</label>
            <input id="sg-b" inputMode="numeric" value={vb} onChange={(e) => setVb(e.target.value)} />
          </div>
        </div>
        {err && <div className="err">{err}</div>}
        <button className="btn" onClick={save} disabled={saving}>{saving ? '儲存中…' : editId ? '儲存修改' : '新增這場'}</button>
        {editId && (
          <div className="row2" style={{ marginTop: 10 }}>
            <button type="button" className="btn ghost" onClick={clear} disabled={saving}>取消修改</button>
            <button type="button" className="btn danger" onClick={remove} disabled={saving}>刪除這場</button>
          </div>
        )}
      </div>

      <h3 className="sec">已輸入的對戰（{games.length} 場）</h3>
      <div className="card" style={{ padding: 4 }}>
        {games.length === 0 && <div className="hint" style={{ padding: '10px' }}>還沒有對戰。</div>}
        {games.map((g) => {
          const r = gameResult(cur, g);
          return (
            <button type="button" className={`game-row${g.id === editId ? ' on' : ''}`} key={g.id} onClick={() => pick(g)}>
              <span className="when">{md(g.date)}（{dowLabel(g.date)}）<small>{kindLabel(g.kind)}</small></span>
              <span className="sc">
                {r
                  ? <>{a.name} <b className="num">{r.scores[a.id]}</b>：<b className="num">{r.scores[b.id]}</b> {b.name}<small>{r.winnerId ? `${r.winnerId === a.id ? a.name : b.name}勝` : '平手'}</small></>
                  : '比數不完整'}
              </span>
              <span className="go" aria-hidden="true">修改</span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}
