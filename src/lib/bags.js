import { BAG_EVENT_TYPES, BAG_TYPE_LABEL, RSVP } from './constants';

// 這種活動類型要帶的球具袋。舊資料沒有 requiredFor 欄位，視為不必帶
export const bagsFor = (bags, event) => bags.filter((b) => (b.requiredFor || []).includes(event.type));

// 必帶場合的顯示文字，例如「練球、硬式」；順序固定（BAG_EVENT_TYPES），不是勾選的先後
export const requiredLabel = (bag) =>
  BAG_EVENT_TYPES.filter((t) => (bag.requiredFor || []).includes(t)).map((t) => BAG_TYPE_LABEL[t]).join('、');

// 球具袋不另外簽到：袋子會不會到場，看保管人對這場活動的回覆。
// byPlayer：這場活動的出席紀錄（Map：playerId → 文件）；playerMap：全隊球員（Map：id → 球員）
// 回傳 yes（會到）、late（會遲到）、no（不會到）、none（保管人還沒回覆）、nobody（沒有保管人，或保管人已被移除）
export function bagState(bag, byPlayer, playerMap) {
  if (!bag.holderId || !playerMap.has(bag.holderId)) return 'nobody';
  const rsvp = byPlayer.get(bag.holderId)?.rsvp;
  return rsvp === RSVP.yes || rsvp === RSVP.late || rsvp === RSVP.no ? rsvp : 'none';
}
