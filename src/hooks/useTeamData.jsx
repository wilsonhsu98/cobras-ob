import { createContext, useContext, useMemo } from 'react';
import { collection, collectionGroup, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { COL, DRAFT_STATUS } from '../lib/constants';
import { byDateTime } from '../lib/dates';
import { gatherTime } from '../lib/gather';
import { normalizeDraft, teamById, teamIdOf } from '../lib/draft';
import { useAuth } from './useAuth';
import { useQuery } from './useFirestore';

const TeamDataContext = createContext(null);

const byNumber = (a, b) => (a.number ?? 999) - (b.number ?? 999) || a.nick.localeCompare(b.nick, 'zh-Hant');

// 剛建立、伺服器還沒回時 createdAt 是 null：當作最新
const createdMs = (d) => d.createdAt?.toMillis?.() ?? Infinity;

/** 全隊共用的資料：球員、頭像、活動、球具袋、尾牙抽獎、分隊選秀、我的出席紀錄。只訂閱一次。 */
export function TeamDataProvider({ children }) {
  const { playerId } = useAuth();

  const players = useQuery(() => collection(db, COL.players), []);
  // 球員自己上傳的頭像（playerId → 資料網址）。只是裝飾：不算進 loading／error，
  // 載入慢或失敗時就先顯示 LINE 頭像或姓氏
  const photos = useQuery(() => collection(db, COL.playerPhotos), []);
  const events = useQuery(() => collection(db, COL.events), []);
  const bags = useQuery(() => collection(db, COL.bags), []);
  // 尾牙抽獎：一年一份文件，最新建立的那份就是「目前的抽獎」。首頁的入口與 /draw 頁都看它。
  // 不算進 loading／error（沒有抽獎的時候與大家無關）；/draw 頁自己看 drawSync 決定要不要顯示「同步中」
  const draws = useQuery(() => collection(db, COL.draws), []);
  // 分隊選秀：一次選秀一份文件。最新建立的那份是「目前的選秀」（/draft 頁與首頁入口看它）；
  // 最新一份「選完了」的是「這一季的分隊」（隊別標示都看它）。同樣不算進 loading／error
  const drafts = useQuery(() => collection(db, COL.drafts), []);
  const mine = useQuery(
    () => (playerId ? query(collectionGroup(db, COL.attendance), where('playerId', '==', playerId)) : null),
    [playerId]
  );

  const value = useMemo(() => {
    const sortedPlayers = [...players.data].sort(byNumber);
    const playerMap = new Map(sortedPlayers.map((p) => [p.id, p]));
    const sortedEvents = [...events.data].sort(byDateTime);
    // 畫面上到處都在用 prizes／pool／winners 當陣列：缺欄位的殘缺文件（手動改壞、或被拒絕的寫入在退回前的本機暫存）
    // 先補成空陣列，不要讓一份壞資料拖垮整個 app（這個 app 沒有 error boundary，一崩就是整頁空白）
    const sortedDraws = draws.data
      .map((d) => ({ ...d, title: d.title ?? '', prizes: d.prizes ?? [], pool: d.pool ?? [], winners: d.winners ?? [] }))
      .sort((a, b) => createdMs(b) - createdMs(a));
    const sortedDrafts = drafts.data.map(normalizeDraft).sort((a, b) => createdMs(b) - createdMs(a));
    const season = sortedDrafts.find((d) => d.status === DRAFT_STATUS.done) || null;
    return {
      loading: players.loading || events.loading || bags.loading,
      error: players.error || events.error || bags.error || mine.error,
      players: sortedPlayers,
      playerMap,
      photoMap: new Map(photos.data.map((p) => [p.id, p.dataUrl])),
      me: playerMap.get(playerId) || null,
      events: sortedEvents,
      // 這場要幾點集合（只有當天該場地的第一場比賽才有，其他回 null）
      gatherOf: (e) => gatherTime(e, sortedEvents),
      bags: [...bags.data].sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant')),
      draws: sortedDraws,
      draw: sortedDraws[0] || null,
      // fromCache：true 代表目前的結果只來自本機快取、伺服器還沒確認（可能是上一輪的舊畫面）
      drawSync: { loading: draws.loading, fromCache: draws.fromCache, error: draws.error },
      drafts: sortedDrafts,
      draft: sortedDrafts[0] || null,
      draftSync: { loading: drafts.loading, fromCache: drafts.fromCache, error: drafts.error },
      season,
      // 這個人這一季屬於哪隊：{ id, name, color, captainId }，沒有分隊就是 null
      teamOf: (id) => (season ? teamById(season, teamIdOf(season, id)) : null),
      myAttendance: new Map(mine.data.map((a) => [a.eventId, a])),
      nickOf: (id) => playerMap.get(id)?.nick || '（已移除）',
    };
  }, [players, photos, events, bags, draws, drafts, mine, playerId]);

  return <TeamDataContext.Provider value={value}>{children}</TeamDataContext.Provider>;
}

export const useTeamData = () => useContext(TeamDataContext);
