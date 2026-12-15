import { useEffect } from 'react';
import { resyncFirestore } from '../lib/firebase';

/**
 * 回到畫面時重新建立即時連線。手機鎖螢幕或切背景再回來，即時連線可能已經死了、SDK 卻不知道
 * （畫面還寫「即時同步中」），之後別人（或自己）的操作都不會出現在這支手機上。
 * 只在抽獎頁用：重連時監聽會用上次的進度續傳，不會重抓全部資料，但標題下的狀態會閃一下。
 */
export function useResyncOnResume() {
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') resyncFirestore(); };
    const onShow = (e) => { if (e.persisted) resyncFirestore(); }; // iOS 的 bfcache 還原頁面不一定會發 visibilitychange
    const onOnline = () => resyncFirestore();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('online', onOnline);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('online', onOnline);
    };
  }, []);
}

/**
 * 抽獎進行中讓螢幕保持亮著：螢幕一鎖，即時連線就容易卡住（見上）。
 * 盡力而為：不支援的瀏覽器（較舊的 iOS 版本、LINE 內建瀏覽器等）、省電模式、沒有權限都直接略過，不影響抽獎。
 * 頁面被切到背景時系統會自動釋放，回到畫面再要一次。
 */
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || !navigator.wakeLock) return undefined;
    let lock = null;
    let stopped = false;
    const acquire = async () => {
      try {
        const l = await navigator.wakeLock.request('screen');
        if (stopped) l.release().catch(() => {});
        else lock = l;
      } catch { /* 略過 */ }
    };
    const onVisible = () => { if (document.visibilityState === 'visible') acquire(); };
    acquire();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      lock?.release().catch(() => {});
    };
  }, [active]);
}
