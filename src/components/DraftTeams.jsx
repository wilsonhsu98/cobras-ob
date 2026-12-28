import { DRAFT_STATUS } from '../lib/constants';
import { batteryCount, currentTurn, rosterIds } from '../lib/draft';
import Avatar from './Avatar';
import TeamChip from './TeamChip';

/** 兩隊目前的名單並排（選秀頁與大螢幕共用）。隊長在最前面，之後依選走的順序；最新一手有底色。輪到的那隊標「▶ 輪到」。 */
export default function DraftTeams({ draft, playerMap, big = false }) {
  const turn = currentTurn(draft);
  const lastId = draft.status === DRAFT_STATUS.live ? draft.picks[draft.picks.length - 1]?.playerId : null;
  return (
    <div className={`draft-teams${big ? ' big' : ''}`}>
      {draft.teams.map((team) => {
        const players = rosterIds(draft, team.id).map((id) => playerMap.get(id)).filter(Boolean);
        const { pitcher, catcher } = batteryCount(players);
        const onTurn = turn?.teamId === team.id;
        return (
          <section key={team.id} className={`dteam${onTurn ? ' on-turn' : ''}`} aria-label={`${team.name}名單`}>
            <header className="dteam-head">
              <TeamChip team={team} className="lg" />
              <span className="num" aria-label={`${players.length} 人`}>{players.length}</span>
            </header>
            {onTurn && <div className="dteam-turn">▶ 輪到</div>}
            <ol className={big && players.length > 7 ? 'many' : undefined}>
              {players.map((p) => (
                <li key={p.id} className={p.id === lastId ? 'latest' : ''}>
                  <Avatar player={p} size={big ? 34 : 28} />
                  <b>{p.nick}</b>
                  {p.id === team.captainId && <span className="tag role">隊長</span>}
                </li>
              ))}
              {players.length === 0 && <li className="none">還沒有人</li>}
            </ol>
            {draft.status !== DRAFT_STATUS.setup && (
              <div className="dteam-need">
                投手 {pitcher}{pitcher === 0 && <b className="lack">（缺）</b>}　捕手 {catcher}{catcher === 0 && <b className="lack">（缺）</b>}
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
