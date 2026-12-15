import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator } from 'firebase/auth';
import {
  getFirestore, initializeFirestore, connectFirestoreEmulator, disableNetwork, enableNetwork,
  persistentLocalCache, persistentMultipleTabManager,
} from 'firebase/firestore';

const env = import.meta.env;

export const USE_EMULATOR = env.VITE_USE_EMULATOR === 'true';

if (env.PROD && USE_EMULATOR) {
  // 正式建置不應該連到 Emulator，檢查 Netlify 環境變數
  console.error('VITE_USE_EMULATOR=true 出現在正式建置中，請檢查環境變數設定。');
}

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});

// 資料快取存在瀏覽器的 IndexedDB：重新打開 app 時，球員、活動、出席人數先用上次的資料立刻顯示，
// 同時向伺服器要最新的，回來後自動更新（不然每次打開都要等連線建好、整批資料下載完才有畫面）。
// IndexedDB 用不了（私密模式、被清掉等）時 SDK 會退回記憶體快取；已經初始化過（Vite 熱更新重跑這個檔）則沿用既有的實例。
function createDb() {
  try {
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
      // 一律用長輪詢（一般的 HTTP 請求），不用串流連線：公司或餐廳的 Wi-Fi 常有代理／防火牆把串流連線緩衝住，
      // 手機的畫面就晚很久才更新（尾牙抽獎曾實機遇到）。長輪詢每個請求都會結束，比較不受影響；
      // 代價是請求變多、速度稍慢（Firestore 讀取額度是按文件數算，不受影響）。SDK 會自動關掉預設的「自動偵測」，兩個不會衝突
      experimentalForceLongPolling: true,
    });
  } catch {
    return getFirestore(app);
  }
}

export const auth = getAuth(app);
export const db = createDb();

if (USE_EMULATOR) {
  // 用同一個 hostname，手機連區網 IP 測試時也能連到電腦上的 Emulator
  const host = location.hostname || '127.0.0.1';
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
}

// 強迫重新建立即時連線（所有監聽會用上次的進度續傳，快取的資料不動）。
// 手機鎖螢幕或切背景再回來時，即時連線可能已經死了、SDK 卻不知道（畫面還寫「同步中」），
// 在這種時候呼叫。同時間只會有一次在進行；失敗就算了，SDK 自己還會繼續重試
let resyncing = null;
export function resyncFirestore() {
  if (!resyncing) {
    resyncing = disableNetwork(db)
      .then(() => enableNetwork(db))
      .catch(() => {})
      .finally(() => { resyncing = null; });
  }
  return resyncing;
}
