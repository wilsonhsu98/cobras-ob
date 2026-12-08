import { BATTERY_CHECK_TYPES, EVENT_TYPE_LABEL, TEAM_NAME } from './constants';
import { md, dowShort } from './dates';
import { bagsFor, bagState } from './bags';
import { GATHER_LEAD } from './gather';
import { countRsvp, coverage } from './stats';

const ICON = { practice: '⚾', hardball: '🏟️', rubberball: '🏟️', softball: '🏟️', party: '🍻' };

// gather：集合時間（'09:45'），只有當天該場地的第一場比賽才有，其他是 null（判斷見 lib/gather.js）
export function buildAnnouncement(event, attendance, players, link, bags = [], gather = null) {
  const lines = [`🐍 ${TEAM_NAME}｜${ICON[event.type]} ${EVENT_TYPE_LABEL[event.type]}通知`];
  if (event.status === 'rain') lines.push('🌧️ 本場因雨取消，大家好好休息！');
  lines.push(`📅 ${md(event.date)}（${dowShort(event.date)}）${event.start}–${event.end}`);
  if (gather && event.status !== 'rain') lines.push(`⏰ ${gather} 集合（開賽前 ${GATHER_LEAD}）`);
  lines.push(`📍 ${event.place}`);
  if (event.opponent) lines.push(`🆚 ${event.opponent}`);
  if (event.jersey) lines.push(`👕 ${event.jersey}`);
  if (event.note) lines.push(`📝 ${event.note}`);
  if (event.status !== 'rain') {
    // 必帶球具：列出袋子與保管人；保管人回覆不會到的另外提醒先轉交
    const need = bagsFor(bags, event);
    if (need.length) {
      const byPlayer = new Map(attendance.map((a) => [a.playerId, a]));
      const playerMap = new Map(players.map((p) => [p.id, p]));
      lines.push(`🎒 必帶球具：${need.map((b) => `${b.name}（${playerMap.get(b.holderId)?.nick || '無保管人'}）`).join('、')}`);
      const risk = need.filter((b) => bagState(b, byPlayer, playerMap) === 'no');
      if (risk.length) lines.push(`⚠️ ${risk.map((b) => b.name).join('、')}的保管人不會到，請先轉交給會到的人`);
    }
    const c = countRsvp(attendance, players.length);
    let s = `目前會到 ${c.coming} 人${c.late ? `（其中 ${c.late} 人會遲到）` : ''}，還有 ${c.none} 位沒回覆`;
    if (BATTERY_CHECK_TYPES.includes(event.type)) { // 壘球、聚會不看投手、捕手
      const cv = coverage(attendance, players);
      const lack = [];
      if (!cv.catcher) lack.push('捕手');
      if (!cv.pitcher) lack.push('投手');
      if (lack.length) s += `，還缺${lack.join('、')}`;
    }
    lines.push(s);
    lines.push(`👉 點這裡回覆出席：${link}`);
  }
  return lines.join('\n');
}
