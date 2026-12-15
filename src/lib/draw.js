// 尾牙抽獎的規則（純函式，不碰 Firestore）。actions.js 的交易與畫面共用同一份，
// 畫面上顯示的「還剩幾位」「幾人可抽」才會跟實際抽的結果一致。
//
// draws/{drawId}：
//   title, oncePerPerson, open（開放給大家看，首頁才會出現入口）,
//   prizes[{ id, name, qty }]、pool[playerId]（現場名單）,
//   phase、prizeId（舞台上的獎項）、winnerEntryId（舞台上正在顯示的得主紀錄）,
//   winners[{ id, prizeId, playerId, at, byId, voided? }]（作廢的留著當紀錄，不算數）
import { DRAW_PHASE } from './constants';

// 獎項、得獎紀錄的代號。不用 crypto.randomUUID：手機用區網 IP 連本機測試時不是安全環境，沒有這個函式
export const newId = () => Math.random().toString(36).slice(2, 10);

export const validWinners = (draw) => (draw.winners || []).filter((w) => !w.voided);
export const drawnCount = (draw, prizeId) => validWinners(draw).filter((w) => w.prizeId === prizeId).length;
export const prizeLeft = (draw, prize) => Math.max(0, prize.qty - drawnCount(draw, prize.id));
export const currentPrize = (draw) => (draw.prizes || []).find((p) => p.id === draw.prizeId) || null;
export const stageWinner = (draw) => (draw.winners || []).find((w) => w.id === draw.winnerEntryId && !w.voided) || null;

// 現在抽得到的人：在現場名單裡，而且（一人限中一次時）還沒中過獎
export function eligibleIds(draw) {
  const won = draw.oncePerPerson ? new Set(validWinners(draw).map((w) => w.playerId)) : new Set();
  return (draw.pool || []).filter((id) => !won.has(id));
}

// 隨機整數 0 ~ n-1。用 crypto，並丟掉會造成取餘數偏差的那一段（n 很小時偏差其實可以忽略，順手做對）
export function randomIndex(n) {
  const limit = Math.floor(2 ** 32 / n) * n;
  const buf = new Uint32Array(1);
  let x;
  do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
  return x % n;
}

// 現在能不能開抽；不行就回傳原因（給畫面顯示），可以就回傳 null
export function startProblem(draw) {
  if (draw.phase === DRAW_PHASE.spinning) return '正在抽獎中';
  const prize = currentPrize(draw);
  if (!prize) return '請先選擇要抽的獎項';
  if (prizeLeft(draw, prize) <= 0) return `「${prize.name}」已經抽完了，請選下一個獎項`;
  if (eligibleIds(draw).length === 0) return '名單裡已經沒有人可以抽了';
  return null;
}

// 目前獎項抽完之後，下一個還有名額的獎項：排在目前獎項後面的優先，沒有再從頭找；都抽完了回 null
export function nextPrize(draw) {
  const prizes = draw.prizes || [];
  const i = prizes.findIndex((p) => p.id === draw.prizeId);
  const ordered = [...prizes.slice(i + 1), ...prizes.slice(0, Math.max(i, 0))];
  return ordered.find((p) => prizeLeft(draw, p) > 0) || null;
}
