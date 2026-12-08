import { RSVP_LABEL } from '../lib/constants';
import { setRsvp } from '../lib/actions';
import { useToast } from '../hooks/useToast';

/** small：矮一點的版本（同一天好幾場、每場各一排時用）；label：提示文字前面加上是哪一場，例如「10:45 這場」 */
export default function RsvpButtons({ eventId, playerId, current, disabled, small = false, label = '' }) {
  const toast = useToast();
  async function choose(k) {
    const next = current === k ? null : k;
    try {
      await setRsvp(eventId, playerId, next);
      toast(next ? `${label}已回覆「${RSVP_LABEL[next]}」` : `${label}已取消回覆`);
    } catch (e) {
      console.error(e);
      toast('沒有存成功，請再試一次');
    }
  }
  return (
    <div className={`rsvp${small ? ' small' : ''}`} role="group" aria-label="出席回覆">
      {Object.keys(RSVP_LABEL).map((k) => (
        <button key={k} data-rsvp={k} aria-pressed={current === k} disabled={disabled} onClick={() => choose(k)}>
          {RSVP_LABEL[k]}
        </button>
      ))}
    </div>
  );
}
