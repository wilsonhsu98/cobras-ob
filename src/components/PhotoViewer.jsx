import Sheet from './Sheet';

/** 點縮圖後放大看照片的視窗（球具照片、抽獎獎項圖共用）。照片存的就是 4:3，所以用同一個 4:3 的 .bag-photo 框。 */
export default function PhotoViewer({ src, title, onClose }) {
  return (
    <Sheet label={title} onClose={onClose}>
      <h2>{title}</h2>
      <img className="bag-photo" src={src} alt={title} />
    </Sheet>
  );
}
