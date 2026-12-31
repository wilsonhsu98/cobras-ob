import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';

// 抽獎舞台的大字名字：不折行，放不下就依比例縮小字（折行會把「Peter」拆成「Pete／r」、「林智偉」拆成「林智／偉」）。
// 元素本身要能被外層限制寬度（見 app.css 的 .draw-who、.draw-spin），這裡才量得出「放不下」。
// 縮到 MIN_SCALE 還放不下就不再縮（名字長到那種程度，讓它稍微超出舞台的邊，舞台本身會裁掉）
const MIN_SCALE = 0.4;

export default function FitText({ text, className }) {
  const ref = useRef(null);

  const fit = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    el.style.fontSize = ''; // 先回到 CSS 給的大小再量
    const room = el.clientWidth;
    const need = el.scrollWidth;
    if (room > 0 && need > room) {
      const size = parseFloat(getComputedStyle(el).fontSize);
      el.style.fontSize = `${Math.max(size * MIN_SCALE, Math.floor((size * room * 10) / need) / 10)}px`;
    }
  }, []);

  useLayoutEffect(fit, [fit, text]); // 在畫面出現之前就縮好，不會看到先折行或先超出的一瞬間

  useEffect(() => {
    window.addEventListener('resize', fit); // 手機轉向、視窗大小改變
    // 網頁字型晚一點才載入，字寬會變（中文字型是分好幾包陸續載入的，ready 只等得到當下載入中的那一批，所以也聽每一批載完）
    document.fonts?.ready.then(fit);
    document.fonts?.addEventListener?.('loadingdone', fit);
    return () => { window.removeEventListener('resize', fit); document.fonts?.removeEventListener?.('loadingdone', fit); };
  }, [fit]);

  return <div ref={ref} className={className}>{text}</div>;
}
