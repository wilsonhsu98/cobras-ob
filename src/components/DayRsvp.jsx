import { RSVP_LABEL } from '../lib/constants';
import { setRsvpMany } from '../lib/actions';
import { dowLabel, md, todayISO } from '../lib/dates';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import EventTitle from './EventTitle';
import RsvpButtons from './RsvpButtons';

/**
 * 同一天有兩場以上時的回覆區（首頁計分板下面）：上面一排「全部會到／會遲到／不會到」整天一起回覆，
 * 下面每場各一排，可以個別調整（例如第一場會到、第二場要先走）。一天只有一場時不會用到這個元件。
 * events：那天還沒結束的場次（依時間排序）；雨天取消的不能回覆，批次回覆會跳過它。
 */
export default function DayRsvp({ events, me, myAttendance, onOpen }) {
  const toast = useToast();
  const { gatherOf } = useTeamData();
  const open =events.filter((e) => e.status !== 'rain');
  const current = (e) => myAttendance.get(e.id)?.rsvp;
  // 每一場都已經是這個回覆，這顆「全部…」就亮起來；各場不一樣時全部都不亮
  const allSame = (k) => open.length > 0 && open.every((e) => current(e) === k);
  const date = events[0].date;
  const dayLabel = date === todayISO() ? '今天' : `${md(date)}（${dowLabel(date)}）`;

  async function chooseAll(k) {
    const next = allSame(k) ? null : k; // 跟單場一樣：再按一次同一顆就取消
    try {
      await setRsvpMany(open.map((e) => e.id), me.id, next);
      toast(next ? `${dayLabel}的 ${open.length} 場都已回覆「${RSVP_LABEL[next]}」` : `已取消${dayLabel}的 ${open.length} 場回覆`);
    } catch (e) {
      console.error(e);
      toast('沒有存成功，請再試一次');
    }
  }

  return (
    <div className="my-rsvp">
      <div className="my-rsvp-q">{me.nick}，{dayLabel}有 {events.length} 場，你會到嗎？</div>
      <div className="rsvp all" role="group" aria-label={`${dayLabel}全部場次一起回覆`}>
        {Object.keys(RSVP_LABEL).map((k) => (
          <button key={k} data-rsvp={k} aria-pressed={allSame(k)} disabled={open.length === 0} onClick={() => chooseAll(k)}>
            全部{RSVP_LABEL[k]}
          </button>
        ))}
      </div>
      {events.map((e) => (
        <div className="day-ev" key={e.id}>
          <button type="button" className="day-ev-head" onClick={() => onOpen(e.id)}>
            <span className="num">{e.start}</span>
            <span className="t">
              <EventTitle event={e} />
              {e.status === 'rain' && <span className="chip rain">雨天取消</span>}
              {gatherOf(e) && <span className="chip gather">{gatherOf(e)} 集合</span>}
            </span>
            <span className="more">明細 ›</span>
          </button>
          <RsvpButtons eventId={e.id} playerId={me.id} current={current(e)} disabled={e.status === 'rain'} small label={`${e.start} 這場`} />
        </div>
      ))}
    </div>
  );
}
