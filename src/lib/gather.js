import { GAME_TYPES, GATHER_MINUTES } from './constants';

// 場地比對：去掉前後空白，並去掉結尾的場號（聯賽把同一個球場的場地寫成「重新-A」「重新-B」，算同一個地方）
const venueKey = (place) => (place || '').trim().replace(/\s*[-－–]\s*[A-Za-z0-9]+$/, '').toLowerCase();

const pad = (n) => String(n).padStart(2, '0');

// 'HH:MM' 往前推 minutes 分鐘（不跨日，最早到 00:00）
export function minusMinutes(time, minutes) {
  const [h, m] = time.split(':').map(Number);
  const t = Math.max(0, h * 60 + m - minutes);
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}`;
}

// 集合提前多久的說法：「1 小時」「90 分鐘」
export const GATHER_LEAD = GATHER_MINUTES % 60 === 0 ? `${GATHER_MINUTES / 60} 小時` : `${GATHER_MINUTES} 分鐘`;

/**
 * 這場要提醒集合的話回傳集合時間（'HH:MM'），不用就回 null。
 * 規則：只有比賽、而且是「同一天、同一個場地的第一場比賽」要提醒 —— 接在後面的場次，人早就在球場了。
 * 練球、聚會不提醒；雨天取消的場次不算（第一場取消、第二場照打，第二場就變成第一場）。
 * events 要已經依時間排好（TeamData 的 events 就是）。
 */
export function gatherTime(event, events) {
  const isLive = (e) => GAME_TYPES.includes(e.type) && e.status !== 'rain';
  if (!isLive(event)) return null;
  const venue = venueKey(event.place);
  const first = events.find((e) => e.date === event.date && isLive(e) && venueKey(e.place) === venue);
  return first?.id === event.id ? minusMinutes(event.start, GATHER_MINUTES) : null;
}
