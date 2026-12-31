import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

// 縮到這個比例還放不下就不再縮（比 FitText 的字級下限寬鬆一點：整行縮的是已經很小的小字）
const MIN_SCALE = 0.4;

/**
 * 一整行由好幾段不同大小的字組成（例如「2027 分隊選秀　第 3／13 輪」），不折行，放不下就整行等比例縮小。
 * 用 transform: scale 縮，不改任何字級，所以平常的大小、大螢幕的字級都跟原本一樣，只有放不下的時候才縮。
 * 元素本身用 width: max-content 排出「自然寬度」，量它跟外層可用寬度的差；外層是置中的 flex，多出來的部分左右對稱，縮完剛好置中。
 * sig：內容的簽名（文字變了就重量）。
 */
export default function FitRow({ className = '', sig, children }) {
  const ref = useRef(null);

  const fit = useCallback(() => {
    const el = ref.current;
    const box = el?.parentElement;
    if (!el || !box) return;
    el.style.transform = ''; // 先回到原大小再量
    const cs = getComputedStyle(box);
    const room = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const need = el.offsetWidth; // offsetWidth 不受 transform 影響
    if (room > 0 && need > room) el.style.transform = `scale(${Math.max(MIN_SCALE, Math.floor((room / need) * 1000) / 1000)})`;
  }, []);

  useLayoutEffect(fit, [fit, sig]); // 在畫面出現之前就縮好

  useEffect(() => {
    window.addEventListener('resize', fit); // 手機轉向、視窗大小改變
    document.fonts?.ready.then(fit); // 網頁字型晚一點才載入，字寬會變（中文字型分好幾包陸續載入，也聽每一批載完）
    document.fonts?.addEventListener?.('loadingdone', fit);
    // 外層寬度變了也要重量；只看外層、只在寬度真的變了才量（自己縮放不會改變外層的寬度）
    const box = ref.current?.parentElement;
    let lastW = box?.clientWidth;
    const ro = box && typeof ResizeObserver === 'function' ? new ResizeObserver(() => { const w = box.clientWidth; if (w !== lastW) { lastW = w; fit(); } }) : null;
    ro?.observe(box);
    return () => { ro?.disconnect(); window.removeEventListener('resize', fit); document.fonts?.removeEventListener?.('loadingdone', fit); };
  }, [fit]);

  return <div ref={ref} className={`fit-row ${className}`}>{children}</div>;
}
