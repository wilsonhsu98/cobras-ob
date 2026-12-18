import { useMemo } from 'react';
import { collection, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { COL } from '../lib/constants';
import { useQuery } from './useFirestore';

/**
 * 一場抽獎的獎項圖（獎項 id → 圖片資料網址）。只在抽獎頁與編輯獎項時訂閱，而且只載入這一場的。
 * 圖只是裝飾：載入慢或失敗就是沒有圖，不影響抽獎，所以不回報 loading／error。
 */
export function usePrizePhotos(drawId) {
  const { data } = useQuery(
    () => (drawId ? query(collection(db, COL.prizePhotos), where('drawId', '==', drawId)) : null),
    [drawId]
  );
  return useMemo(() => new Map(data.map((p) => [p.id, p.dataUrl])), [data]);
}
