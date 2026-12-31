import { DRAFT_STATUS } from '../lib/constants';
import { batteryCount, currentTurn, firstPickId, orderedTeams, rosterIds } from '../lib/draft';
import Avatar from './Avatar';
import FitList from './FitList';
import TeamChip from './TeamChip';

/** 兩隊目前的名單並排（選秀頁與大螢幕共用）。隊長在最前面，之後依選走的順序；最新一手有底色。輪到的那隊標「▶ 輪到」。 */
export default function DraftTeams({ draft, playerMap, big = false }) {
  const turn = currentTurn(draft);
  const topId = firstPickId(draft);
  const lastId = draft.status === DRAFT_STATUS.live ? draft.picks[draft.picks.length - 1]?.playerId : null;
  return (
    <div className={`draft-teams${big ? ' big' : ''}`}>
      {orderedTeams(draft).map((team) => {
        const players = rosterIds(draft, team.id).map((id) => playerMap.get(id)).filter(Boolean);
        const { pitcher, catcher } = batteryCount(players);
        const onTurn = turn?.teamId === team.id;
        return (
          <section key={team.id} className={`dteam${onTurn ? ' on-turn' : ''}`} aria-label={`${team.name}名單`}>
            <header className="dteam-head">
              <span className="dteam-id">
                {onTurn && <span className="dteam-turn">▶ 輪到</span>}
                <TeamChip team={team} className="lg" />
              </span>
              <span className="num" aria-label={`${players.length} 人`}>{players.length}</span>
            </header>
            <FitList fit={big} sig={players.map((p) => p.id).join()}>
              {players.map((p) => (
                <li key={p.id} className={p.id === lastId ? 'latest' : ''}>
                  <Avatar player={p} size={big ? 34 : 28} />
                  <span className="nm">
                    <b>{p.nick}</b>
                    {p.id === team.captainId && <span className="tag role">隊長</span>}
                    {p.id === topId && <span className="tag top">★ 狀元</span>}
                  </span>
                </li>
              ))}
              {players.length === 0 && <li className="none">還沒有人</li>}
            </FitList>
            {draft.status !== DRAFT_STATUS.setup && (
              <div className="dteam-need">
                <span className="need-item">投手 {pitcher}{pitcher === 0 && <b className="lack">缺</b>}</span>{' '}
                <span className="need-item">捕手 {catcher}{catcher === 0 && <b className="lack">缺</b>}</span>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
