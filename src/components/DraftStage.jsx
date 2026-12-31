import { DRAFT_STATUS } from '../lib/constants';
import { currentTurn, firstPickId, orderedTeams, remainingIds, rosterIds, teamById, totalRounds } from '../lib/draft';
import Avatar from './Avatar';
import Confetti from './Confetti';
import FitRow from './FitRow';
import FitText from './FitText';
import TeamChip from './TeamChip';

/**
 * 選秀舞台：黑底橘字的計分板風格（沿用抽獎舞台的樣式）。大家的手機與大螢幕都看這個：
 * 上面是第幾輪，中間是剛被選走的人（進了哪一隊），下面是現在輪到哪一隊。big 是投影用的大版。
 * 每一手寫進文件後，各手機同時換成新的一位（同步的是結果，不是動畫）。
 */
export default function DraftStage({ draft, playerMap, big = false }) {
  const live = draft.status === DRAFT_STATUS.live;
  const done = draft.status === DRAFT_STATUS.done;
  const turn = currentTurn(draft);
  const turnTeam = turn && teamById(draft, turn.teamId);
  const last = draft.picks[draft.picks.length - 1] || null;
  const lastPlayer = last && playerMap.get(last.playerId);
  const lastTeam = last && teamById(draft, last.teamId);
  const topId = firstPickId(draft); // 第一手選的人（狀元）剛被選走時，舞台上特別標出來
  const captain = (team) => playerMap.get(team?.captainId)?.nick ?? '';

  let info;
  let status;
  let confetti = null; // 狀元剛被選走的那一刻灑花
  if (draft.status === DRAFT_STATUS.setup) {
    info = <div className="draw-wait">選秀還沒開始</div>;
    status = draft.teams.map((t) => `${t.name}隊長 ${captain(t)}`).join('　');
  } else if (done) {
    info = (
      <div className="draw-teaser" key="done">
        <FitText className="draw-name" text="選秀完成！" />
        <div className="draw-sub">
          {orderedTeams(draft).map((t) => (
            <span key={t.id} className="done-team"><TeamChip team={t} className="lg" /> <span className="num">{rosterIds(draft, t.id).length}</span> 人</span>
          ))}
        </div>
      </div>
    );
    status = '兩隊名單在「分隊」頁籤';
  } else if (!last || !lastPlayer) {
    info = <div className="draw-name idle">？</div>;
    status = `${teamById(draft, draft.firstTeamId)?.name ?? ''}先選`;
  } else {
    const showReal = Boolean(lastPlayer.name) && lastPlayer.name !== lastPlayer.nick; // 沒有綽號時綽號就是全名，不要寫兩次
    info = (
      <div className="draw-win" key={last.id}>
        <Avatar player={lastPlayer} size={big ? 112 : 64} />
        <div className="draw-who">
          <FitText className="draw-name hit" text={lastPlayer.nick} />
          <div className="draw-sub">
            {showReal && lastPlayer.name}
            {lastPlayer.number != null && <span className="num">{showReal ? '　' : ''}#{lastPlayer.number}</span>}
          </div>
          <div className="draft-to">進了 <TeamChip team={lastTeam} className="lg" />{last.playerId === topId && <span className="tag top">★ 選秀狀元</span>}</div>
        </div>
      </div>
    );
    status = `已選 ${draft.picks.length}／${draft.pool.length} 人，還剩 ${remainingIds(draft).length} 人`;
    if (last.playerId === topId) confetti = <Confetti seed={last.id} count={64} />;
  }

  return (
    <div className={`draw-stage draft-stage${big ? ' big' : ''}`}>
      <div className="draw-prize">
        <FitRow className="prize-line" sig={`${draft.title}|${live && turn ? turn.round : ''}`}>
          <span>{draft.title}</span>
          {live && turn && <small className="num">第 {turn.round}／{totalRounds(draft)} 輪</small>}
        </FitRow>
      </div>
      <div className="draw-main">
        <div className="draw-info">{info}</div>
      </div>
      {live && turnTeam && (
        <div className="draft-turn" key={`${turnTeam.id}-${draft.picks.length}`}>
          <span>輪到</span><TeamChip team={turnTeam} className="lg" /><span>選人</span>
          {captain(turnTeam) && <small>隊長 {captain(turnTeam)}</small>}
        </div>
      )}
      <FitText className="draw-status" text={status} />
      {/* 螢幕閱讀器只在每一手出來時唸一次 */}
      {confetti}
      <div className="sr-only" aria-live="polite">{live && last && lastPlayer ? `${lastTeam?.name ?? ''}選了 ${lastPlayer.nick}` : ''}</div>
    </div>
  );
}
