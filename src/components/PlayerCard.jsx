import { useTeamData } from '../hooks/useTeamData';
import Avatar from './Avatar';
import TeamChip from './TeamChip';

export default function PlayerCard({ player, onOpen }) {
  const team = useTeamData().teamOf(player.id);
  return (
    <button className="pcard" onClick={() => onOpen(player.id)}>
      <div className="pband"><span className="num">{player.number ?? ''}</span><Avatar player={player} /></div>
      <div className="pbody">
        <div className="pnick">{player.nick}</div>
        <div className="pname">{player.name}</div>
        <div className="ppos">{player.positions?.length ? player.positions.join('、') : '位置未填'}</div>
        {team && <TeamChip team={team} className="on-card" />}{' '}
        {player.role && <span className="tag role">{player.role}</span>}{' '}
        {player.experience && <span className="tag">{player.experience}</span>}
      </div>
    </button>
  );
}
