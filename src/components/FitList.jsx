import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

// 縮到這個字級還放不下就不再縮（那種螢幕實在太矮，讓卡片把多出來的裁掉，不要把頁面撐高）
const MIN_PX = 6;

// 名單內容的高度，用最後一列的版面位置算（offsetTop 不受 transform 影響）。
// 不用 scrollHeight：最新一手那列有彈出動畫（scale 從 .6 放大），動畫進行中 scrollHeight 會少算，動畫結束後就多出幾 px
const contentHeight = (el) => {
  const last = el.lastElementChild;
  return last ? last.offsetTop + last.offsetHeight - el.offsetTop : 0; // 名單本身不是定位元素，列與名單的 offsetParent 相同
};

/**
 * 一個高度被外層限制住的名單（<ol>）：列太多放不下時，把整份名單的字級等比例縮小，直到剛好放進去。
 * 名單裡的頭像、間距、標籤都要用 em 寫（跟著這個元素的字級走），縮字級就等於整份名單等比例縮小。
 * 外層要讓這個元素的高度是被限制的（flex: 1; min-height: 0），這裡才量得出「放不下」。
 * 選秀大螢幕的兩隊名單用：每隊最多十幾人，不分欄、不捲動，矮的螢幕就縮小。fit 為 false 時什麼都不做。
 * sig 是名單內容的簽名（人數、誰在名單上），變了就重新量。
 */
export default function FitList({ fit = true, sig, className, children }) {
  const ref = useRef(null);

  const run = useCallback(() => {
    const el = ref.current;
    if (!el || !fit) return;
    el.style.fontSize = ''; // 先回到 CSS 給的最大字級再量
    const room = el.clientHeight;
    if (room <= 0) return;
    // 縮一次後列高不是完全跟字級成比例（1px 的分隔線不會縮），所以最多再修正幾次
    for (let i = 0; i < 6; i += 1) {
      const need = contentHeight(el);
      if (need <= room + 0.5) break;
      const size = parseFloat(getComputedStyle(el).fontSize);
      el.style.fontSize = `${Math.max(MIN_PX, Math.floor((size * room * 995) / need) / 1000)}px`;
    }
  }, [fit]);

  useLayoutEffect(run, [run, sig]); // 在畫面出現之前就縮好，不會看到先超出的一瞬間

  useEffect(() => {
    if (!fit) return undefined;
    const el = ref.current;
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(run) : null; // 視窗大小、手機轉向、卡片高度改變
    ro?.observe(el);
    window.addEventListener('resize', run);
    // 網頁字型晚一點才載入、字高會變（中文字型是分好幾包陸續載入的，ready 只等得到當下載入中的那一批，所以也聽每一批載完）
    document.fonts?.ready.then(run);
    document.fonts?.addEventListener?.('loadingdone', run);
    return () => { ro?.disconnect(); window.removeEventListener('resize', run); document.fonts?.removeEventListener?.('loadingdone', run); };
  }, [fit, run]);

  return <ol ref={ref} className={className}>{children}</ol>;
}
