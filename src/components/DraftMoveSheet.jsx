import { useState } from 'react';
import { moveDraftPlayer } from '../lib/actions';
import { captainIds, teamById, teamIdOf } from '../lib/draft';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import Avatar from './Avatar';
import SearchBox from './SearchBox';
import Sheet from './Sheet';
import TeamChip from './TeamChip';

/**
 * 補分隊／調隊（管理者，選完之後）：新加入的、當天沒到而沒被選的人放進一隊，或調到另一隊。
 * 每改一個就立刻存（沒有儲存鈕）；原本的選秀紀錄不動，只多一筆調動紀錄。隊長不能調。
 */
export default function DraftMoveSheet({ draft, byId, onClose, onApplied }) {
  const { players } = useTeamData();
  const toast = useToast();
  const unassigned = players.filter((p) => teamIdOf(draft, p.id) == null).length;
  const [filter, setFilter] = useState(unassigned > 0 ? '尚未分隊' : '全部');
  const [q, setQ] = useState('');
  const [busyId, setBusyId] = useState(null);
  const captains = captainIds(draft);

  const keyword = q.trim();
  const list = players
    .filter((p) => filter === '全部' || teamIdOf(draft, p.id) == null)
    .filter((p) => !keyword || `${p.name}${p.nick}${p.number ?? ''}`.includes(keyword));

  async function move(p, teamId) {
    setBusyId(p.id);
    try {
      const next = await moveDraftPlayer(draft.id, p.id, teamId, byId);
      if (next) onApplied?.(next);
      toast(teamId ? `${p.nick} 已放進${teamById(draft, teamId)?.name}` : `${p.nick} 已移出分隊`);
    } catch (error) {
      console.error(error);
      toast(`操作失敗：${error.message || error.code}`);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Sheet label="補分隊或調隊" onClose={onClose}>
      <h2>補分隊／調隊</h2>
      <p className="hint" style={{ marginTop: -6 }}>改了就立刻生效，「分隊」頁籤上的名單會跟著變。</p>
      <SearchBox value={q} onChange={setQ} placeholder="搜尋姓名、綽號或背號" label="搜尋球員" />
      <div className="filters" role="group" aria-label="篩選">
        {['尚未分隊', '全部'].map((f) => (
          <button key={f} aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === '尚未分隊' ? `尚未分隊（${unassigned}）` : f}</button>
        ))}
      </div>
      <div className="card" style={{ padding: '4px 14px', marginTop: 8 }}>
        {list.map((p) => {
          const teamId = teamIdOf(draft, p.id);
          return (
            <div className="move-row" key={p.id}>
              <Avatar player={p} size={36} />
              <span className="who"><b>{p.nick}</b><small>{p.name}{p.number != null ? `　#${p.number}` : ''}{p.role ? `　${p.role}` : ''}</small></span>
              {captains.includes(p.id)
                ? <TeamChip team={teamById(draft, teamId)} />
                : (
                  <select
                    aria-label={`${p.nick} 的分隊`}
                    value={teamId ?? ''}
                    disabled={busyId === p.id}
                    onChange={(e) => move(p, e.target.value)}
                  >
                    <option value="">尚未分隊</option>
                    {draft.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                  </select>
                )}
            </div>
          );
        })}
        {list.length === 0 && <div className="hint" style={{ padding: '10px 0' }}>{filter === '尚未分隊' ? '每個人都有分隊了。' : '找不到符合的球員。'}</div>}
      </div>
    </Sheet>
  );
}
