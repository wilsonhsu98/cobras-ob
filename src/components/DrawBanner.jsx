import { Link } from 'react-router-dom';
import { DRAW_PHASE } from '../lib/constants';
import { currentPrize } from '../lib/draw';
import { useTeamData } from '../hooks/useTeamData';

/** 首頁最上面的「抽獎進行中」入口：管理者在抽獎頁按「開始抽獎」後才出現，結束就消失。 */
export default function DrawBanner() {
  const { draw, drawSync } = useTeamData();
  // 伺服器確認過才顯示：快取裡若有上一次的「進行中」，不能讓人點進一個早就結束的抽獎
  if (!draw?.open || drawSync.fromCache) return null;
  const prize = currentPrize(draw);
  const spinning = draw.phase === DRAW_PHASE.spinning;
  return (
    <Link className="draw-banner" to="/draw">
      <span className="lamp-dot" aria-hidden="true" />
      <span className="t">
        <b>{draw.title}　進行中</b>
        <small>{spinning && prize ? `正在抽「${prize.name}」，點進去看` : '點進去，跟著主持人同步看抽獎'}</small>
      </span>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
    </Link>
  );
}
