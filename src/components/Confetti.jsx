import { useMemo } from 'react';

const COLORS = ['#FF9A3C', '#FFD166', '#F3EDE3', '#E8741E', '#6FCF7A'];

/**
 * 彩帶：從舞台上緣落下，純 CSS 動畫（尾牙抽獎揭曉得主、選秀選走狀元共用）。
 * 要放在 `position: relative; overflow: hidden` 的舞台裡面；seed 一換就重新隨機一份。
 * 動作減少的偏好設定下整個不顯示（見 app.css 的 prefers-reduced-motion）。
 */
export default function Confetti({ seed, count = 36 }) {
  const bits = useMemo(() => Array.from({ length: count }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.5,
    dur: 1.8 + Math.random() * 1.4,
    rot: 360 + Math.random() * 540,
    w: 6 + Math.random() * 6,
    color: COLORS[i % COLORS.length],
  })), [seed, count]);
  return (
    <div className="confetti" aria-hidden="true">
      {bits.map((b, i) => (
        <i key={i} style={{ left: `${b.left}%`, width: b.w, height: b.w * 1.6, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, '--rot': `${b.rot}deg` }} />
      ))}
    </div>
  );
}
