// 分隊賽戰績：純函式，介面與動作都從這裡算。
//
// 戰績存在選秀文件裡：drafts/{id}.games = [{ id, date, kind, scores: { [隊 id]: 得分 }, at, byId }]
//   date：比賽日期（YYYY-MM-DD，台北時間）；同一天可以有好幾場，同一天的順序看 at
//   kind：'baseball'（棒球，硬式或軟式不分）或 'softball'（壘球）
// **跟賽程活動沒有關係**：一天可能打兩場、也不一定每場都排在賽程裡，所以戰績由管理者在「分隊」組另外輸入。
// 兩隊的勝敗和、得失分都由 games 算出來，不存計數器。
export const SQUAD_KINDS = [
  { key: 'baseball', label: '棒球' },
  { key: 'softball', label: '壘球' },
];
export const kindLabel = (key) => SQUAD_KINDS.find((k) => k.key === key)?.label ?? '';

// 新的在前：日期晚的在前，同一天後輸入的在前
export const sortGames = (games) => [...games].sort((a, b) => b.date.localeCompare(a.date) || (b.at ?? 0) - (a.at ?? 0));

// 一場的結果；winnerId 為 null 代表平手。比數不完整（舊資料、壞資料）回傳 null
export function gameResult(draft, game) {
  const [a, b] = draft.teams;
  const sa = game.scores?.[a.id];
  const sb = game.scores?.[b.id];
  if (!Number.isFinite(sa) || !Number.isFinite(sb)) return null;
  return { scores: { [a.id]: sa, [b.id]: sb }, winnerId: sa > sb ? a.id : sb > sa ? b.id : null };
}

// 檢查要新增／修改的一場；沒問題回傳空字串。分隊要選完（兩隊名單確定）才能輸入戰績
export function gameProblem(draft, { date, kind, scores }) {
  if (draft.status !== 'done') return '選秀完成後才能輸入戰績';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return '請選擇比賽日期';
  if (!SQUAD_KINDS.some((k) => k.key === kind)) return '請選擇棒球或壘球';
  for (const t of draft.teams) {
    const v = scores?.[t.id];
    if (!Number.isInteger(v) || v < 0 || v > 999) return `請填${t.name}的得分（0 以上的整數，沒得分填 0）`;
  }
  return '';
}

const blank = () => ({ w: 0, l: 0, t: 0, gf: 0, ga: 0 });

/**
 * 兩隊的戰績。回傳 { rec, count }：
 * rec[隊 id][baseball | softball | total] = { w, l, t, gf, ga }（勝、敗、和、得分、失分）；count 是已輸入的場數。
 */
export function standings(draft) {
  const rec = {};
  for (const t of draft.teams) rec[t.id] = { baseball: blank(), softball: blank(), total: blank() };
  let count = 0;
  for (const g of draft.games || []) {
    const r = gameResult(draft, g);
    if (!r || !SQUAD_KINDS.some((k) => k.key === g.kind)) continue;
    count += 1;
    for (const t of draft.teams) {
      const other = draft.teams.find((o) => o.id !== t.id);
      const outcome = r.winnerId == null ? 't' : r.winnerId === t.id ? 'w' : 'l';
      for (const bucket of [rec[t.id][g.kind], rec[t.id].total]) {
        bucket[outcome] += 1;
        bucket.gf += r.scores[t.id];
        bucket.ga += r.scores[other.id];
      }
    }
  }
  return { rec, count };
}

// 「1W0L」；有平手才多一段「1W1L1T」；一場都沒打過是「—」
export const recordText = (r) => (r.w + r.l + r.t === 0 ? '—' : `${r.w}W${r.l}L${r.t ? `${r.t}T` : ''}`);
