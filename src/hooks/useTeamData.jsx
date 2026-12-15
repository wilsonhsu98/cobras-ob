import { createContext, useContext, useMemo } from 'react';
import { collection, collectionGroup, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { COL } from '../lib/constants';
import { byDateTime } from '../lib/dates';
import { gatherTime } from '../lib/gather';
import { useAuth } from './useAuth';
import { useQuery } from './useFirestore';

const TeamDataContext = createContext(null);

const byNumber = (a, b) => (a.number ?? 999) - (b.number ?? 999) || a.nick.localeCompare(b.nick, 'zh-Hant');

// 剛建立、伺服器還沒回時 createdAt 是 null：當作最新
const createdMs = (d) => d.createdAt?.toMillis?.() ?? Infinity;

/** 全隊共用的資料：球員、頭像、活動、球具袋、尾牙抽獎、我的出席紀錄。只訂閱一次。 */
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
      myAttendance: new Map(mine.data.map((a) => [a.eventId, a])),
      nickOf: (id) => playerMap.get(id)?.nick || '（已移除）',
    };
  }, [players, photos, events, bags, draws, mine, playerId]);

  return <TeamDataContext.Provider value={value}>{children}</TeamDataContext.Provider>;
}

export const useTeamData = () => useContext(TeamDataContext);
