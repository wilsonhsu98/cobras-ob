// 「相容模式」：強制 Firestore 用長輪詢（一般的 HTTP 請求）、不用串流連線。
// 公司或餐廳的 Wi-Fi 常有代理／防火牆把串流連線擋住或緩衝，資料晚很久才到（或根本不來），
// 長輪詢每次回應都會結束，比較不受影響，代價是速度稍慢、請求較多。預設關，使用者自己在抽獎頁開。
// 存在 localStorage，由 firebase.js 在初始化時讀（所以切換後要重新載入頁面才生效）。
// iOS 的「加到主畫面」app 與 Safari 的 localStorage 是分開的，所以開關要在 app 裡面按，不能靠網址參數。
const KEY = 'cobras:longpoll';

export function longPollingOn() {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

// 回傳設定有沒有真的存進去（私密模式等情況 localStorage 寫不進去，這時重新載入也不會有變化）
export function setLongPolling(on) {
  try {
    if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY);
    return longPollingOn() === on;
  } catch {
    return false;
  }
}
