import Avatar from './Avatar';

/**
 * 勾選球員的名單：全選／全不選、已勾選人數，每人一列 checkbox（跟尾牙抽獎的現場名單同一套做法）。
 * 全隊約 30 人，不放搜尋。players 是可以勾的人；picked 是已勾選的 playerId 的 Set；onChange 收到新的 Set。
 */
export default function PlayerPicker({ players, picked, onChange, note = '' }) {
  const toggle = (id) => { const n = new Set(picked); if (n.has(id)) n.delete(id); else n.add(id); onChange(n); };
  const setAll = (on) => { const n = new Set(picked); for (const p of players) { if (on) n.add(p.id); else n.delete(p.id); } onChange(n); };

  return (
    <>
      <div className="row2" style={{ margin: '10px 0 4px' }}>
        <button type="button" className="btn small ghost" onClick={() => setAll(true)}>全選</button>
        <button type="button" className="btn small ghost" onClick={() => setAll(false)}>全不選</button>
      </div>
      <div className="count-note">已勾選 {players.filter((p) => picked.has(p.id)).length} 人／可選 {players.length} 人{note}</div>
      <div className="card" style={{ padding: '4px 14px' }}>
        {players.map((p) => (
          <label className="pool-row" key={p.id}>
            <input type="checkbox" checked={picked.has(p.id)} onChange={() => toggle(p.id)} />
            <Avatar player={p} size={36} />
            <span className="who"><b>{p.nick}</b> <small>{p.name}{p.number != null ? `　#${p.number}` : ''}{p.role ? `　${p.role}` : ''}</small></span>
          </label>
        ))}
      </div>
    </>
  );
}
