import { useState } from 'react';
import { POSITION_FILTERS as FILTERS } from '../lib/roster';
import { profileComplete } from '../lib/stats';
import { useTeamData } from '../hooks/useTeamData';
import PlayerCard from '../components/PlayerCard';
import PlayerSheet from '../components/PlayerSheet';
import ProfileEditSheet from '../components/ProfileEditSheet';
import SearchBox from '../components/SearchBox';

export default function RosterPage() {
  const { players, me, season, teamOf } = useTeamData();
  const [filter, setFilter] = useState('全部');
  const [teamFilter, setTeamFilter] = useState('all'); // all｜球隊 id｜none（尚未分隊）
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(false);

  const keyword = q.trim();
  const list = players
    .filter(FILTERS[filter])
    .filter((p) => teamFilter === 'all' || (teamOf(p.id)?.id ?? 'none') === teamFilter)
    .filter((p) => !keyword || `${p.name}${p.nick}${p.number ?? ''}${p.relation ?? ''}`.includes(keyword));
  const done = players.filter(profileComplete).length;

  return (
    <>
      <h2 className="page">點將錄</h2>

      {me && !profileComplete(me) && (
        <div className="notice mine">
          你的球員卡還沒填完，讓隊友更認識你吧。
          <button className="btn small" onClick={() => setEditing(true)}>完成我的球員卡</button>
        </div>
      )}

      <SearchBox value={q} onChange={setQ} placeholder="搜尋名字、綽號、背號或關係" label="搜尋球員" />
      <div className="filters" role="group" aria-label="依位置篩選">
        {Object.keys(FILTERS).map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>
      {season && (
        <div className="filters" role="group" aria-label="依分隊篩選" style={{ paddingTop: 0 }}>
          {[{ id: 'all', name: '全部隊' }, ...season.teams, { id: 'none', name: '尚未分隊' }].map((t) => (
            <button key={t.id} aria-pressed={teamFilter === t.id} onClick={() => setTeamFilter(t.id)}>{t.name}</button>
          ))}
        </div>
      )}
      <div className="count-note">共 {list.length} 位　已完成球員卡 {done}／{players.length}</div>

      <div className="pgrid">
        {list.map((p) => <PlayerCard key={p.id} player={p} onOpen={setOpenId} />)}
      </div>
      {list.length === 0 && <div className="notice">找不到符合的球員，換個關鍵字試試。</div>}

      {openId && <PlayerSheet playerId={openId} onClose={() => setOpenId(null)} onEdit={() => { setOpenId(null); setEditing(true); }} />}
      {editing && <ProfileEditSheet onClose={() => setEditing(false)} />}
    </>
  );
}
