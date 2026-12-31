import { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

// 視窗開著時鎖住背景捲動。疊了好幾層、或同時被拆掉（切換身分、離開頁面）時，
// 不能靠「還原成自己開啟前的值」，不然拆除順序一變就會永遠鎖住；改用計數，最後一層關掉才還原
let lockCount = 0;
let savedOverflow = '';
function lockScroll() {
  if (lockCount++ === 0) savedOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
}
function unlockScroll() {
  if (--lockCount === 0) document.body.style.overflow = savedOverflow;
}

const SWIPE_MIN = 60; // 橫向至少滑這麼多像素才算
const Chevron = ({ d }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

/** 底部視窗。full 為全螢幕版（例如球員名冊），疊在其他視窗上時 Esc 只關最上面那層。
 *  className：加在視窗本體上的額外 class（例如大螢幕抽獎要換背景）。
 *  fit：橫向大螢幕用（class 有 fit-screen）。視窗內所有尺寸都用 --u（＝視窗高度的 1%）換算，這裡用視窗本體實際量到的高度算 --u，
 *  不靠 CSS 的 dvh：iOS 轉向後 dvh 可能還停在轉之前的高度，卡片已經是新高度、字卻還是舊的大小，就會被裁掉（2026-12-31 實機回報）。
 *  closeOnBackdrop=false 時點背景不關閉（裁切照片要拖曳，滑鼠拖出視窗外放開會被當成點背景）。
 *  nav={{ onPrev, onNext, prevLabel, nextLabel }}：視窗可以切換到前一個／後一個（例如活動），
 *  手機左右滑動（往左滑＝下一個）、桌機按標題列的箭頭或鍵盤左右鍵；沒有前一個／後一個時該方向給 null */
export default function Sheet({ label, onClose, head, full = false, className = '', closeOnBackdrop = true, fit = false, nav, children }) {
  const overlay = useRef(null);
  const panel = useRef(null);
  const touch = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const navRef = useRef(nav);
  navRef.current = nav;

  function go(dir) {
    const fn = dir === 'prev' ? navRef.current?.onPrev : navRef.current?.onNext;
    if (!fn) return;
    fn();
    panel.current?.scrollTo({ top: 0 }); // 換一個就從頭看，不要停在上一個捲到的位置
  }
  const goRef = useRef(go);
  goRef.current = go;

  // --sh ＝ 視窗本體實際高度（--u 是它扣掉安全區域後的 1%，見 app.css）。視窗本體是 overlay（position: fixed; inset: 0）的 100%，永遠等於真正看得到的高度；
  // CSS 裡的 100dvh 只是還沒量到之前的備用值。尺寸一變（轉向、網址列收放、投影機換解析度）就重算，
  // 值有變時發一個 resize，讓 FitText、FitList 照新的字級重量一次（它們的卡片尺寸不一定跟著變，ResizeObserver 不會通知）
  useLayoutEffect(() => {
    const el = panel.current;
    if (!fit || !el) return undefined;
    const apply = () => {
      const h = el.clientHeight;
      if (h <= 0) return;
      // 只寫視窗本體的高度（--sh），--u 由 CSS 用它扣掉上下安全區域後除以 100（JS 讀不到 env()，CSS 才算得出來）
      if (el.style.getPropertyValue('--sh') === `${h}px`) return;
      el.style.setProperty('--sh', `${h}px`);
      window.dispatchEvent(new Event('resize'));
    };
    apply();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    window.addEventListener('resize', apply);
    window.addEventListener('orientationchange', apply);
    // iOS 轉向後版面常晚一點才定下來（先通知、後排版），多量一次
    let t;
    const later = () => { clearTimeout(t); t = setTimeout(apply, 350); };
    window.addEventListener('orientationchange', later);
    return () => {
      ro?.disconnect();
      clearTimeout(t);
      window.removeEventListener('resize', apply);
      window.removeEventListener('orientationchange', apply);
      window.removeEventListener('orientationchange', later);
    };
  }, [fit]);

  useEffect(() => {
    const onKey = (e) => {
      const all = document.querySelectorAll('.overlay');
      if (all[all.length - 1] !== overlay.current) return; // 疊了好幾層時只有最上面那層反應
      if (e.key === 'Escape') closeRef.current();
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && navRef.current) {
        if (e.target.closest?.('input, textarea, select, [contenteditable="true"]')) return; // 在打字，方向鍵是移動游標
        goRef.current(e.key === 'ArrowLeft' ? 'prev' : 'next');
      }
    };
    document.addEventListener('keydown', onKey);
    lockScroll();
    panel.current?.querySelector('.x')?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      unlockScroll();
    };
  }, []);

  function onTouchStart(e) {
    // portal 的事件會沿著 React 樹往上冒（例如疊在上面的全螢幕名單），只處理真的發生在這個視窗裡的單指觸碰
    if (e.touches.length !== 1 || !e.currentTarget.contains(e.target)) { touch.current = null; return; }
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
  }
  function onTouchEnd(e) {
    const s = touch.current;
    touch.current = null;
    if (!s || !e.changedTouches.length) return;
    const dx = e.changedTouches[0].clientX - s.x;
    const dy = e.changedTouches[0].clientY - s.y;
    // 要夠長、而且明顯是橫的；斜著或直著滑（捲動頁面）不切換
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    go(dx < 0 ? 'next' : 'prev');
  }

  const swipe = nav ? { onTouchStart, onTouchEnd, onTouchCancel: () => { touch.current = null; } } : {};

  return createPortal(
    <div className={`overlay${full ? ' full' : ''}`} ref={overlay} onClick={(e) => { if (closeOnBackdrop && e.target === e.currentTarget) onClose(); }}>
      <div className={`sheet${full ? ' full' : ''}${className ? ` ${className}` : ''}`} role="dialog" aria-modal="true" aria-label={label} ref={panel} {...swipe}>
        <div className="sheet-head">
          <div>{head}</div>
          <div className="sheet-tools">
            {nav && (
              <>
                <button className="nav-btn" onClick={() => go('prev')} disabled={!nav.onPrev} aria-label={nav.prevLabel || '上一個'} title={nav.prevLabel}><Chevron d="M15 5l-7 7 7 7" /></button>
                <button className="nav-btn" onClick={() => go('next')} disabled={!nav.onNext} aria-label={nav.nextLabel || '下一個'} title={nav.nextLabel}><Chevron d="M9 5l7 7-7 7" /></button>
              </>
            )}
            <button className="x" onClick={onClose} aria-label="關閉"><Chevron d="M5 5l14 14M19 5L5 19" /></button>
          </div>
        </div>
        {children}
      </div>
    </div>,
    document.body
  );
}
