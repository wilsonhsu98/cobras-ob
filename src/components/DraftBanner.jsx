import { Link } from 'react-router-dom';
import { DRAFT_STATUS } from '../lib/constants';
import { currentTurn, teamById } from '../lib/draft';
import { useTeamData } from '../hooks/useTeamData';

/** 首頁最上面的「選秀進行中」入口：管理者按「開始選秀」後才出現，選完就消失（之後在「分隊」頁籤看名單）。 */
export default function DraftBanner() {
  const { draft, draftSync } = useTeamData();
  // 伺服器確認過才顯示：快取裡若有上一次的「進行中」，不能讓人點進一個早就結束的選秀
  if (!draft || draft.status !== DRAFT_STATUS.live || draftSync.fromCache) return null;
  const turn = currentTurn(draft);
  const team = turn && teamById(draft, turn.teamId);
  return (
    <Link className="draw-banner" to="/draft">
      <span className="lamp-dot" aria-hidden="true" />
      <span className="t">
        <b>{draft.title}　進行中</b>
        <small>{team ? `現在輪到${team.name}選人，點進去看` : '點進去，跟著看分隊選秀'}</small>
      </span>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </Link>
  );
}
