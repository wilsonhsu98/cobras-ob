import { EVENT_TYPE_LABEL } from '../lib/constants';
import { dowLabel, md } from '../lib/dates';
import { GATHER_LEAD } from '../lib/gather';
import { countRsvp } from '../lib/stats';
import { useEventAttendance } from '../hooks/useEventAttendance';
import { useTeamData } from '../hooks/useTeamData';
import DayRsvp from './DayRsvp';
import EventTitle from './EventTitle';
import RsvpButtons from './RsvpButtons';

// dayEvents：event 那天還沒結束的所有場次（含 event 自己）。兩場以上時回覆區改成整天一起回覆（DayRsvp）
export default function Scoreboard({ event, dayEvents = [event], onOpen }) {
  const { players, me, myAttendance, gatherOf } = useTeamData();
  const gather = gatherOf(event); // 當天該場地的第一場比賽才有；練球、後面的場次是 null
  const { data: attendance, loading, fromCache, error } = useEventAttendance(event.id);
  const c = countRsvp(attendance, players.length);
  const rain = event.status === 'rain';
  // 伺服器還沒確認（或讀取失敗）時顯示「–」。不能只看 loading：快取裡若已有別的 query 載入的
  // 「我自己的那一筆」，Firestore 會立刻交出只含這一筆的部分結果（例如 0／0／1／37），再過一陣子才變成真的數字
  const n = (v) => (loading || fromCache || error ? '–' : v);

  return (
    <>
      <button type="button" className={`board ${rain ? 'rain' : ''}`} aria-label="下一場活動，點開看明細" onClick={() => onOpen(event.id)}>
        <div className="board-top">
          <span>下一場{EVENT_TYPE_LABEL[event.type]}</span>
          <span className={`lamp ${rain ? 'off' : ''}`}>{rain ? '雨天取消' : '照常舉行'}</span>
        </div>
        <div className="board-main">
          <div className="digits num">{md(event.date)}</div>
          <div className="board-when">{dowLabel(event.date)}<br /><span className="num">{event.start}</span></div>
          <img className="board-logo" src="/logo.webp" alt="" />
        </div>
        <div className="board-title"><EventTitle event={event} /></div>
        <div className="board-place">{event.place}</div>
        {gather && (
          <div className="board-gather">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
            <span className="num">{gather}</span>
            <span>集合</span>
            <small>開賽前 {GATHER_LEAD}</small>
          </div>
        )}
        <div className="board-cells">
          <div><span className="num">{n(c.yes)}</span><span>會到</span></div>
          <div><span className="num">{n(c.late)}</span><span>會遲到</span></div>
          <div><span className="num">{n(c.no)}</span><span>不會到</span></div>
          <div><span className="num">{n(c.none)}</span><span>未回覆</span></div>
        </div>
      </button>
      {me && dayEvents.length > 1 && <DayRsvp events={dayEvents} me={me} myAttendance={myAttendance} onOpen={onOpen} />}
      {me && dayEvents.length <= 1 && (
        <div className="my-rsvp">
          <div className="my-rsvp-q">{me.nick}，你這次會到嗎？</div>
          <RsvpButtons eventId={event.id} playerId={me.id} current={myAttendance.get(event.id)?.rsvp} disabled={rain} />
          <button className="link-btn" onClick={() => onOpen(event.id)}>看出席名單和地圖</button>
        </div>
      )}
    </>
  );
}
