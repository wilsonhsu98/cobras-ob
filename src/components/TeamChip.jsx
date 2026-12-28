/** 隊名標籤：兩隊長得一樣，靠隊名文字分辨（不用顏色分隊）。className 可加 lg（放大）。 */
export default function TeamChip({ team, className = '' }) {
  if (!team) return null;
  return <span className={`chip team ${className}`.trim()}>{team.name}</span>;
}
