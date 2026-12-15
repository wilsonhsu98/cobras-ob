import { useState } from 'react';
import { resyncFirestore } from '../lib/firebase';
import { longPollingOn, setLongPolling } from '../lib/netmode';
import { useToast } from '../hooks/useToast';

/**
 * 畫面沒更新或更新很慢時，使用者自己能做的兩件事：重新連線（立刻重建即時連線）、
 * 相容模式（改用長輪詢，見 lib/netmode.js，切換後會重新載入頁面）。
 * 在抽獎頁底部，所有人都看得到：卡住的通常是觀眾的手機，App 自己偵測不到（SDK 仍以為在線上）。
 */
export default function NetTools() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const on = longPollingOn();

  async function reconnect() {
    setBusy(true);
    await resyncFirestore();
    setBusy(false);
    toast('已重新連線，畫面幾秒內會更新');
  }

  function toggle() {
    if (!setLongPolling(!on)) { toast('這個瀏覽器存不了設定，無法切換'); return; }
    location.reload();
  }

  return (
    <div className="card net-tools">
      <b>畫面沒更新，或更新很慢？</b>
      <p className="hint">
        在公司或餐廳的 Wi-Fi 有時會這樣。先按「重新連線」；還是很慢，再{on ? '看要不要關掉' : '開'}「相容模式」
        （會重新載入頁面，改用相容性較高的連線方式，速度稍慢、較耗流量）。
      </p>
      <div className="row2">
        <button className="btn small ghost" disabled={busy} onClick={reconnect}>{busy ? '連線中…' : '重新連線'}</button>
        <button className="btn small ghost" onClick={toggle}>{on ? '關閉相容模式' : '開啟相容模式'}</button>
      </div>
      {on && <p className="hint">目前是相容模式。</p>}
    </div>
  );
}
