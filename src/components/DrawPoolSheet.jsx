import { useMemo, useState } from 'react';
import { setDrawPool } from '../lib/actions';
import { validWinners } from '../lib/draw';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import Avatar from './Avatar';
import SearchBox from './SearchBox';
import Sheet from './Sheet';

/** 編輯尾牙抽獎的現場名單（管理者）：勾選的人才會被抽到。已經中獎的人會標出來。 */
export default function DrawPoolSheet({ draw, onClose }) {
  const { players } = useTeamData();
  const toast = useToast();
  const [picked, setPicked] = useState(() => new Set(draw.pool));
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  // 中獎的人 → 獎項名稱（只列有效的，作廢的不算）
  const wonPrize = useMemo(() => {
    const names = new Map(draw.prizes.map((p) => [p.id, p.name]));
    return new Map(validWinners(draw).map((w) => [w.playerId, names.get(w.prizeId) || '']));
  }, [draw]);

  const keyword = q.trim();
  const list = players.filter((p) => !keyword || `${p.name}${p.nick}${p.number ?? ''}`.includes(keyword));
  const toggle = (id) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const setMany = (on) => setPicked((s) => { const n = new Set(s); for (const p of list) { if (on) n.add(p.id); else n.delete(p.id); } return n; });

  async function save() {
    setSaving(true);
    setErr('');
    try {
      // 依球員順序存，不管勾選的先後
      await setDrawPool(draw.id, players.filter((p) => picked.has(p.id)).map((p) => p.id));
      toast('已儲存現場名單');
      onClose();
    } catch (error) {
      console.error(error);
      setErr(`儲存失敗：${error.code || error.message}`);
      setSaving(false);
    }
  }

  return (
    <Sheet label="編輯現場名單" onClose={onClose}>
      <h2>現場名單</h2>
      <p className="hint" style={{ marginTop: -6 }}>勾選的人才會被抽到。把沒到現場的人勾掉，抽到不在場的人就不會尷尬。</p>
      <SearchBox value={q} onChange={setQ} placeholder="搜尋姓名、綽號或背號" label="搜尋球員" />
      <div className="row2" style={{ margin: '10px 0 4px' }}>
        <button type="button" className="btn small ghost" onClick={() => setMany(true)}>{keyword ? '全選搜尋結果' : '全選'}</button>
        <button type="button" className="btn small ghost" onClick={() => setMany(false)}>{keyword ? '全不選搜尋結果' : '全不選'}</button>
      </div>
      <div className="count-note">已勾選 {players.filter((p) => picked.has(p.id)).length} 人／全隊 {players.length} 人</div>
      <div className="card" style={{ padding: '4px 14px' }}>
        {list.map((p) => (
          <label className="pool-row" key={p.id}>
            <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
            <Avatar player={p} size={36} />
            <span className="who"><b>{p.nick}</b> <small>{p.name}{p.number != null ? `　#${p.number}` : ''}</small></span>
            {wonPrize.has(p.id) && <span className="chip gather">已中 {wonPrize.get(p.id)}</span>}
          </label>
        ))}
        {list.length === 0 && <div className="hint" style={{ padding: '10px 0' }}>找不到符合的球員。</div>}
      </div>
      {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
      <button className="btn" style={{ marginTop: 14 }} onClick={save} disabled={saving}>{saving ? '儲存中…' : '儲存名單'}</button>
    </Sheet>
  );
}
