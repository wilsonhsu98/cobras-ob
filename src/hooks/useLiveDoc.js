import { useEffect, useRef, useState } from 'react';
import { resyncFirestore } from '../lib/firebase';

// active 開始後過了 ms 毫秒才回 true；active 變 false 就歸零
export function useAfter(active, ms) {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    if (!active) { setOk(false); return undefined; }
    const t = setTimeout(() => setOk(true), ms);
    return () => clearTimeout(t);
  }, [active, ms]);
  return ok;
}

/**
 * 「大家的手機同步看同一份文件」的共用邏輯，做法同抽獎頁（DrawPage），選秀頁用。
 * live：onSnapshot 監聽到的文件；sync：{ loading, fromCache, error }。回傳：
 *  - doc：要顯示的文件。主持人自己的操作比監聽到的新時（監聽還沒追上）先用自己的，不等即時連線
 *  - synced：伺服器確認過至少一次。快取裡若有上一次的舊文件，Firestore 會立刻交出它，不能直接顯示
 *  - waitedLong：等了很久還沒確認（網路不穩），畫面可以補一行提示
 *  - status：標題下的同步狀態 { ok, text }，除了顏色還有符號與文字
 *  - setMine：主持人的操作寫入成功後，把回傳的完整文件交給這裡
 * 自己的操作超過 3 秒還沒被監聽追上，就主動重連，之後每 6 秒再試（見 actions.js 的 mutateDoc 說明）。
 */
export function useLiveDoc(live, sync) {
  const [mine, setMine] = useState(null);

  const syncedRef = useRef(false);
  if (!sync.loading && !sync.fromCache) syncedRef.current = true;
  const synced = syncedRef.current;
  const waitedLong = useAfter(!synced && !sync.error, 8000);
  // 確認過之後若連線又斷了，保留最後的畫面、只標示「連線中斷」。回到畫面時會主動重連，短暫的中斷不用嚇人
  const online = !sync.fromCache;
  const offlineLong = useAfter(!online, 2500);

  const ahead = Boolean(mine && live && mine.id === live.id && mine.rev > (live.rev ?? 0));
  const aheadLong = useAfter(ahead, 3000);
  useEffect(() => {
    if (!aheadLong) return undefined;
    resyncFirestore();
    const t = setInterval(resyncFirestore, 6000);
    return () => clearInterval(t);
  }, [aheadLong]);

  const status = ahead && aheadLong
    ? { ok: false, text: '○ 剛才的操作已送出，正在跟伺服器重新對齊…' }
    : !online && offlineLong
      ? { ok: false, text: '○ 連線中斷，畫面可能不是最新的' }
      : { ok: true, text: '● 即時同步中' };

  return { doc: ahead ? mine : live, synced, waitedLong, status, setMine };
}
