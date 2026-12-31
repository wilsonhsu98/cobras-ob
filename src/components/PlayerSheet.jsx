import { attendanceByYear, attendWeights, heldEvents } from '../lib/stats';
import { usePlayerAttended } from '../hooks/useEventAttendance';
import { useTeamData } from '../hooks/useTeamData';
import Avatar from './Avatar';
import Sheet from './Sheet';
import TeamChip from './TeamChip';
import { firstPickId } from '../lib/draft';

export default function PlayerSheet({ playerId, onClose, onEdit }) {
  const { playerMap, events, me, teamOf, season } = useTeamData();
  const player = playerMap.get(playerId);
  const { data: attended } = usePlayerAttended(playerId);
  if (!player) return null;
  const byYear = attendanceByYear(heldEvents(events), attendWeights(attended));
  const team = teamOf(player.id);

  return (
    <Sheet label={player.nick} onClose={onClose}>
      <div className="pcard pcard-lg">
        <div className="pband"><span className="num">{player.number ?? ''}</span><Avatar player={player} /></div>
        <div className="pbody">
          <div className="pnick">{player.nick}</div>
          <div className="pname">{player.name}</div>
          {team && <TeamChip team={team} className="on-card" />}{' '}
          {player.role && <span className="tag role">{player.role}</span>}
          {season && firstPickId(season) === player.id && <>{' '}<span className="tag top">★ {season.year} 選秀狀元</span></>}
        </div>
      </div>
      <dl className="kv wide" style={{ marginTop: 12 }}>
        <dt>守備位置</dt><dd>{player.positions?.join('、') || '—'}</dd>
        <dt>投打</dt><dd>{player.batsThrows || '—'}</dd>
        <dt>與眼鏡蛇的關係</dt><dd>{player.relation || '—'}</dd>
        <dt>棒球經歷</dt><dd>{player.experience || '—'}</dd>
        <dt>職業</dt><dd>{player.job || '—'}</dd>
        <dt>支持球隊</dt><dd>{player.favoriteTeam || '—'}</dd>
        <dt>招牌絕技</dt><dd>{player.skill || '—'}</dd>
        <dt>出席</dt>
        <dd>
          {byYear.length
            ? byYear.map((s) => <div key={s.year}>{s.year} {s.attended}/{s.held} ({s.pct}%)</div>)
            : '—'}
        </dd>
      </dl>
      {me?.id === player.id && (
        <button className="btn" style={{ marginTop: 14 }} onClick={onEdit}>編輯我的球員卡</button>
      )}
    </Sheet>
  );
}
