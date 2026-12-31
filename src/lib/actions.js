// 所有寫入 Firestore 的動作集中在這裡
import {
  addDoc, collection, deleteDoc, doc, getDocs, increment, query, runTransaction, serverTimestamp,
  setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { ATTEND_RSVPS, COL, DRAFT_STATUS, DRAW_PHASE } from './constants';
import { addDays, dateKey, parseISO, toISO } from './dates';
import { currentPrize, eligibleIds, newId, prizeLeft, randomIndex, startProblem } from './draw';
import { gameProblem as squadGameProblem } from './squad';
import { captainIds, normalizeDraft, pickPatch, startProblem as draftStartProblem, teamIdOf, undoPatch } from './draft';

// ── 出席 ──
const attendanceRef = (eventId, playerId) => doc(db, COL.events, eventId, COL.attendance, playerId);

const rsvpData = (eventId, playerId, rsvp) => ({ playerId, eventId, rsvp: rsvp ?? null, updatedAt: serverTimestamp() });

export function setRsvp(eventId, playerId, rsvp) {
  return setDoc(attendanceRef(eventId, playerId), rsvpData(eventId, playerId, rsvp), { merge: true });
}

// 同一天有好幾場時一次回覆（首頁的「全部會到」等）。用同一個 batch：全部成功或全部失敗，不會只回覆到一半
export function setRsvpMany(eventIds, playerId, rsvp) {
  const batch = writeBatch(db);
  for (const eventId of eventIds) {
    batch.set(attendanceRef(eventId, playerId), rsvpData(eventId, playerId, rsvp), { merge: true });
  }
  return batch.commit();
}

// ── 活動（管理者）──
export async function createEvents(base, repeatWeeks = 1) {
  const seriesId = repeatWeeks > 1 ? crypto.randomUUID() : null;
  const batch = writeBatch(db);
  for (let i = 0; i < repeatWeeks; i++) {
    const date = toISO(addDays(parseISO(base.date), i * 7));
    batch.set(doc(collection(db, COL.events)), {
      ...base, date, dateKey: dateKey(date), status: 'on', seriesId, createdAt: serverTimestamp(),
    });
  }
  await batch.commit();
  return repeatWeeks;
}

// 只改這一場（重複練球建出的每一場都是獨立的文件）。出席回覆存在活動底下，
// 改日期、時間也不受影響；狀態（雨天取消）另外用 setEventStatus
export const updateEvent = (eventId, { type, date, title, start, end, place, opponent, jersey, note }) =>
  updateDoc(doc(db, COL.events, eventId), {
    type, date, dateKey: dateKey(date), title, start, end, place, opponent, jersey, note: note || '', updatedAt: serverTimestamp(),
  });

export const setEventStatus = (eventId, status) =>
  updateDoc(doc(db, COL.events, eventId), { status });

export async function deleteEvent(eventId) {
  // Firestore 刪除文件不會連帶刪子集合，先刪出席紀錄
  const snap = await getDocs(collection(db, COL.events, eventId, COL.attendance));
  const batch = writeBatch(db);
  snap.forEach((d) => batch.delete(d.ref));
  batch.delete(doc(db, COL.events, eventId));
  await batch.commit();
}

// ── 球員 ──
export const updateMyProfile = (playerId, data) =>
  updateDoc(doc(db, COL.players, playerId), { ...data, updatedAt: serverTimestamp() });

export const addPlayer = ({ name, nick, number }) =>
  addDoc(collection(db, COL.players), {
    name, nick: nick || name, number: number === '' || number == null ? null : Number(number),
    isAdmin: false, role: '', positions: [], batsThrows: '', relation: '', experience: '', skill: '', job: '', favoriteTeam: '',
    bound: false, createdAt: serverTimestamp(),
  });

// 管理職（ADMIN_ROLES）；有管理職就是管理者，空字串代表一般隊員
export const setPlayerRole = (playerId, role) =>
  updateDoc(doc(db, COL.players, playerId), { role, isAdmin: role !== '' });

// ── 球員頭像 ──
// 自己上傳的頭像放在 playerPhotos；刪掉就退回 LINE 頭像（players.pictureUrl，只有 line-auth 能寫）
const playerPhotoRef = (playerId) => doc(db, COL.playerPhotos, playerId);

export const setPlayerPhoto = (playerId, dataUrl) =>
  setDoc(playerPhotoRef(playerId), { dataUrl, updatedAt: serverTimestamp() });

export const removePlayerPhoto = (playerId) => deleteDoc(playerPhotoRef(playerId));

export async function unbindPlayer(playerId) {
  const snap = await getDocs(query(collection(db, COL.lineBindings), where('playerId', '==', playerId)));
  const batch = writeBatch(db);
  snap.forEach((d) => batch.delete(d.ref));
  // 這個位子可能換別人綁，舊的 LINE 頭像與自己上傳的頭像一起清掉
  batch.update(doc(db, COL.players, playerId), { bound: false, pictureUrl: null });
  batch.delete(playerPhotoRef(playerId));
  await batch.commit();
}

export async function deletePlayer(playerId) {
  const batch = writeBatch(db);
  batch.delete(doc(db, COL.players, playerId));
  batch.delete(playerPhotoRef(playerId));
  await batch.commit();
}

// ── 球具袋管理（管理者）──
// photo：圖片資料網址；undefined 代表不動照片，null 代表移除
const bagPhotoRef = (bagId) => doc(db, COL.bagPhotos, bagId);

function applyBagPhoto(batch, bagId, photo) {
  if (photo === undefined) return;
  if (photo) batch.set(bagPhotoRef(bagId), { dataUrl: photo, updatedAt: serverTimestamp() });
  else batch.delete(bagPhotoRef(bagId));
}

// requiredFor：必帶場合（活動類型的 key 陣列，見 BAG_EVENT_TYPES），空陣列代表不是必帶
export async function addBag({ name, items, requiredFor = [], holderId, photo }) {
  const ref = doc(collection(db, COL.bags));
  const batch = writeBatch(db);
  batch.set(ref, { name, items, requiredFor, holderId, updatedAt: serverTimestamp() });
  applyBagPhoto(batch, ref.id, photo);
  await batch.commit();
}

export async function updateBag(bagId, { name, items, requiredFor = [] }, photo) {
  const batch = writeBatch(db);
  batch.update(doc(db, COL.bags, bagId), { name, items, requiredFor, updatedAt: serverTimestamp() });
  applyBagPhoto(batch, bagId, photo);
  await batch.commit();
}

// 保管紀錄（handoffs）會保留，上面記有當時的球具袋名稱
export async function deleteBag(bagId) {
  const batch = writeBatch(db);
  batch.delete(doc(db, COL.bags, bagId));
  batch.delete(bagPhotoRef(bagId));
  await batch.commit();
}

// ── 球具保管（一步完成）──
// 接手：toId === byId === 自己。指定別人：byId 是管理者（rules 擋掉一般成員）。
// 用 transaction 讀最新的保管人當 fromId，同時接手時紀錄才不會錯。
export function setBagHolder(bagId, toId, byId, missing = '') {
  const bagRef = doc(db, COL.bags, bagId);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(bagRef);
    if (!snap.exists()) throw new Error(`bag ${bagId} not found`);
    const { name, holderId } = snap.data();
    if (holderId === toId) return;
    tx.update(bagRef, { holderId: toId, updatedAt: serverTimestamp() });
    tx.set(doc(collection(db, COL.handoffs)), {
      bagId, bagName: name, fromId: holderId ?? null, toId, byId, missing, createdAt: serverTimestamp(),
    });
  });
}

// ── 尾牙抽獎（管理者）──
// 狀態都在一份 draws 文件裡，大家的手機用 onSnapshot 看同一份。會改到階段、得獎紀錄的動作都用 transaction：
// 讀最新的文件再寫，兩位管理者同時按、或前一個動作還沒寫完時，才不會互相蓋掉。
// 隨機（誰中獎）在管理者的瀏覽器裡抽：伺服器端抽要用 Cloud Functions（Blaze 付費），我們不用；
// 每個得主都留有紀錄（誰抽的、何時），對隊內的尾牙來說夠了
const drawRef = (drawId) => doc(db, COL.draws, drawId);

// 回傳寫入後的完整文件（沒有要改就回 null）。**畫面不能只靠即時監聽（onSnapshot）看到自己的操作結果**：
// transaction 走獨立的直接請求、不經過即時連線，也不會先套用在本機。手機鎖螢幕或切背景回來後，
// 即時連線常會卡住：操作其實成功了（別台裝置看得到），這支手機的畫面卻不會變，看起來就是「按了沒反應」。
// 所以每次寫入都把 rev 加 1，並把結果回傳給呼叫的人，主持人的畫面先用這份，等監聽追上 rev 再換回去
// （選秀 drafts 用同一套，見下面的 mutateDraft）
async function mutateDoc(col, id, notFound, fn, normalize = (d) => d) {
  const ref = doc(db, col, id);
  let next = null;
  await runTransaction(db, async (tx) => {
    next = null; // 交易衝突時會整個重跑，只留最後成功的那一次
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error(notFound);
    const cur = normalize({ id, ...snap.data() });
    const patch = fn(cur);
    if (!patch) return;
    const rev = (cur.rev ?? 0) + 1;
    tx.update(ref, { ...patch, rev, updatedAt: serverTimestamp() });
    next = { ...cur, ...patch, rev };
  });
  return next;
}

const mutateDraw = (drawId, fn) => mutateDoc(COL.draws, drawId, '找不到這場抽獎', fn);

const idleStage = { phase: DRAW_PHASE.idle, winnerEntryId: null };

// 現場名單的來源：有 eventId 就用那場活動回覆「會到」「會遲到」的人（實際有沒有到現場，開抽前再勾掉沒來的），
// 沒有就用 playerIds（全部球員）
export async function createDraw({ title, prizes, oncePerPerson, eventId, playerIds }) {
  let pool = playerIds;
  if (eventId) {
    const snap = await getDocs(collection(db, COL.events, eventId, COL.attendance));
    const coming = new Set(snap.docs.map((d) => d.data()).filter((a) => ATTEND_RSVPS.includes(a.rsvp)).map((a) => a.playerId));
    pool = playerIds.filter((id) => coming.has(id));
  }
  const ref = await addDoc(collection(db, COL.draws), {
    title, prizes, pool, oncePerPerson, open: false, ...idleStage, prizeId: null, winners: [],
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return ref.id;
}

// 改標題、獎項、「一人限中一次」。拿掉的獎項如果正好在舞台上，舞台回到還沒選獎項的狀態
export const updateDraw = (drawId, { title, prizes, oncePerPerson }) => mutateDraw(drawId, (d) => {
  if (d.phase === DRAW_PHASE.spinning) throw new Error('正在抽獎中，抽完這一位再修改');
  const stageGone = d.prizeId && !prizes.some((p) => p.id === d.prizeId);
  return { title, prizes, oncePerPerson, ...(stageGone ? { prizeId: null, ...idleStage } : {}) };
});

export const setDrawPool = (drawId, pool) => updateDoc(drawRef(drawId), { pool, rev: increment(1), updatedAt: serverTimestamp() });

// 開放＝首頁出現「抽獎進行中」的入口，大家的手機可以進來看。
// 從「沒開放」變成「開放」時，舞台回到「還沒選獎項」：目前獎項（prizeId）與上一輪的畫面是存在文件裡的，結束抽獎不會清掉，
// 不重置的話，再按一次「開始抽獎」就會直接接回上次停的獎項，看起來像是一按開始就自動選了獎項（2026-12-31 隊長回報）。
// 得獎紀錄、現場名單都不動，只重置舞台；已經是開放中的不會被重置
export const setDrawOpen = (drawId, open) => mutateDraw(drawId, (d) => {
  if (!open && d.phase === DRAW_PHASE.spinning) throw new Error('正在抽獎中，揭曉後再結束');
  return open && !d.open ? { open, prizeId: null, ...idleStage } : { open };
});

export const selectDrawPrize = (drawId, prizeId) => mutateDraw(drawId, (d) => {
  if (d.phase === DRAW_PHASE.spinning) throw new Error('正在抽獎中，不能換獎項');
  return { prizeId, ...idleStage };
});

// 開抽：舞台進入 spinning，各手機開始播名字跳動的動畫。這時文件裡還沒有得主，沒有劇透
export const startDraw = (drawId) => mutateDraw(drawId, (d) => {
  const problem = startProblem(d);
  if (problem) throw new Error(problem);
  return { phase: DRAW_PHASE.spinning, winnerEntryId: null };
});

// 停：在這裡才抽出得主，寫入得獎紀錄，舞台進入 revealed，各手機同時停在這個人
export const stopDraw = (drawId, byId) => mutateDraw(drawId, (d) => {
  if (d.phase !== DRAW_PHASE.spinning) throw new Error('目前沒有在抽獎');
  const prize = currentPrize(d);
  const pool = eligibleIds(d);
  if (!prize || prizeLeft(d, prize) <= 0 || pool.length === 0) throw new Error('沒有可以抽的獎項或名單，請按「取消」');
  const entry = { id: newId(), prizeId: prize.id, playerId: pool[randomIndex(pool.length)], at: Date.now(), byId };
  return { winners: [...d.winners, entry], phase: DRAW_PHASE.revealed, winnerEntryId: entry.id };
});

// 卡住時的退路（例如名單被改到沒人可抽）：回到還沒抽的狀態，不產生得主
export const cancelDraw = (drawId) => mutateDraw(drawId, (d) => (
  d.phase === DRAW_PHASE.spinning ? { ...idleStage } : null
));

// 得主不在場：這筆作廢（留著當紀錄、不算數），並把他移出現場名單；該獎項回到還沒抽的狀態可以再抽
export const voidDrawWinner = (drawId, entryId) => mutateDraw(drawId, (d) => {
  if (d.phase === DRAW_PHASE.spinning) throw new Error('正在抽獎中，揭曉後再作廢');
  const entry = d.winners.find((w) => w.id === entryId && !w.voided);
  if (!entry) throw new Error('找不到這筆得獎紀錄');
  return {
    winners: d.winners.map((w) => (w.id === entryId ? { ...w, voided: true } : w)),
    pool: d.pool.filter((id) => id !== entry.playerId),
    ...(d.winnerEntryId === entryId ? idleStage : {}),
  };
});

// 清掉所有得獎紀錄重來（獎項與名單保留；之前被移出名單的人要自己加回去）
export const resetDraw = (drawId) => mutateDraw(drawId, (d) => {
  if (d.phase === DRAW_PHASE.spinning) throw new Error('正在抽獎中，揭曉後再清除');
  return { winners: [], ...idleStage };
});

// 獎項圖放在 prizePhotos（文件 ID ＝ 獎項 id）；set：{ 獎項id: 圖片資料網址 }，remove：[獎項id]。
// 跟抽獎文件分開寫：圖片寫失敗時，獎項設定已經存好，由呼叫的人提示重傳
const prizePhotoRef = (prizeId) => doc(db, COL.prizePhotos, prizeId);

export async function savePrizePhotos(drawId, { set = {}, remove = [] }) {
  const entries = Object.entries(set);
  if (!entries.length && !remove.length) return;
  const batch = writeBatch(db);
  entries.forEach(([prizeId, dataUrl]) => batch.set(prizePhotoRef(prizeId), { drawId, dataUrl, updatedAt: serverTimestamp() }));
  remove.forEach((prizeId) => batch.delete(prizePhotoRef(prizeId)));
  await batch.commit();
}

// 刪除抽獎時，獎項圖一起刪（用 drawId 查，之前改掉、刪掉的獎項留下的圖也一併清掉）
export async function deleteDraw(drawId) {
  const snap = await getDocs(query(collection(db, COL.prizePhotos), where('drawId', '==', drawId)));
  const batch = writeBatch(db);
  snap.forEach((d) => batch.delete(d.ref));
  batch.delete(drawRef(drawId));
  await batch.commit();
}

// ── 分隊選秀（管理者）──
// 跟尾牙抽獎同一套做法：狀態都在一份 drafts 文件裡，大家的手機用 onSnapshot 看同一份；
// 會改到選秀紀錄的動作都用 transaction 讀最新的文件再寫（兩位管理者同時按只會有一個成功），
// 並回傳寫入後的完整文件，主持人的畫面先用這份（見上面 mutateDoc 的說明）。
// 規則（輪到誰、能不能選）在 lib/draft.js，畫面與這裡共用同一份
const draftRef = (draftId) => doc(db, COL.drafts, draftId);
const mutateDraft = (draftId, fn) => mutateDoc(COL.drafts, draftId, '找不到這場選秀', fn, normalizeDraft);

// 選秀名單 = 管理者在新增視窗勾好的 playerIds；兩位隊長不進名單（他們一開始就在自己的隊）。建立後，開始前還可以在「編輯選秀名單」再改
// 某場活動回覆「會到」「會遲到」的人（新增選秀時，選秀名單先勾這些人）
export async function attendingPlayerIds(eventId) {
  const snap = await getDocs(collection(db, COL.events, eventId, COL.attendance));
  return new Set(snap.docs.map((d) => d.data()).filter((a) => ATTEND_RSVPS.includes(a.rsvp)).map((a) => a.playerId));
}

// playerIds ＝ 管理者在新增視窗勾好的選秀名單（隊長不會進名單）
export async function createDraft({ title, year, teams, playerIds }) {
  const pool = playerIds;
  const captains = teams.map((t) => t.captainId);
  const ref = await addDoc(collection(db, COL.drafts), {
    title, year, teams, pool: pool.filter((id) => !captains.includes(id)),
    status: DRAFT_STATUS.setup, firstTeamId: null, picks: [], moves: [], rev: 0,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  });
  return ref.id;
}

// 改標題、年度、隊名與隊長。只能在還沒開始時改；新的隊長若原本在名單裡，自動從名單移除
export const updateDraft = (draftId, { title, year, teams }) => mutateDraft(draftId, (d) => {
  if (d.status !== DRAFT_STATUS.setup) throw new Error('選秀開始後不能修改設定（要改請先「重新來過」）');
  const captains = teams.map((t) => t.captainId);
  return { title, year, teams, pool: d.pool.filter((id) => !captains.includes(id)) };
});

export const setDraftPool = (draftId, pool) => mutateDraft(draftId, (d) => {
  if (d.status !== DRAFT_STATUS.setup) throw new Error('選秀開始後不能修改名單');
  const captains = captainIds(d);
  return { pool: pool.filter((id) => !captains.includes(id)) };
});

// 開始選秀：決定誰先選（firstTeamId 沒給就隨機），之後首頁會出現入口。亂數在管理者的瀏覽器裡抽，同抽獎
export const startDraft = (draftId, firstTeamId) => mutateDraft(draftId, (d) => {
  const problem = draftStartProblem(d);
  if (problem) throw new Error(problem);
  const first = d.teams.some((t) => t.id === firstTeamId) ? firstTeamId : d.teams[randomIndex(d.teams.length)].id;
  return { status: DRAFT_STATUS.live, firstTeamId: first, picks: [], moves: [] };
});

export const pickDraftPlayer = (draftId, playerId, byId) => mutateDraft(draftId, (d) => pickPatch(d, playerId, byId));

export const undoDraftPick = (draftId) => mutateDraft(draftId, (d) => undoPatch(d));

// 清掉選秀紀錄與調動，回到還沒開始的狀態（隊長、名單保留）
export const resetDraft = (draftId) => mutateDraft(draftId, () => (
  { status: DRAFT_STATUS.setup, firstTeamId: null, picks: [], moves: [], games: [] }
));

// ── 分隊戰績（存在選秀文件的 games 裡，跟賽程活動無關；規則見 lib/squad.js）──
// game = { date, kind, scores: { [隊 id]: 得分 } }。選完之後才能輸入，每一步都在 transaction 裡再檢查一次
export const addSquadGame = (draftId, game, byId) => mutateDraft(draftId, (d) => {
  const problem = squadGameProblem(d, game);
  if (problem) throw new Error(problem);
  const { date, kind, scores } = game;
  return { games: [...d.games, { id: newId(), date, kind, scores, at: Date.now(), byId }] };
});

export const updateSquadGame = (draftId, gameId, game) => mutateDraft(draftId, (d) => {
  if (!d.games.some((g) => g.id === gameId)) throw new Error('找不到這場比賽，可能已經被刪除');
  const problem = squadGameProblem(d, game);
  if (problem) throw new Error(problem);
  const { date, kind, scores } = game;
  return { games: d.games.map((g) => (g.id === gameId ? { ...g, date, kind, scores } : g)) };
});

export const deleteSquadGame = (draftId, gameId) => mutateDraft(draftId, (d) => ({ games: d.games.filter((g) => g.id !== gameId) }));

// 選完之後把某人放到某隊（新加入、當天沒到尾牙而沒被選的人），或調到另一隊；teamId 為空代表移出分隊。
// 只留一筆新紀錄，不動原本的選秀紀錄。隊長不能調動
export const moveDraftPlayer = (draftId, playerId, teamId, byId) => mutateDraft(draftId, (d) => {
  if (d.status !== DRAFT_STATUS.done) throw new Error('選完之後才能補分隊、調隊');
  if (captainIds(d).includes(playerId)) throw new Error('隊長不能調隊');
  const to = teamId || null;
  if (teamIdOf(d, playerId) === to) return null;
  return { moves: [...d.moves, { playerId, teamId: to, at: Date.now(), byId }] };
});

export const deleteDraft = (draftId) => deleteDoc(draftRef(draftId));
