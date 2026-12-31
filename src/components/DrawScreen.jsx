import { useTeamData } from '../hooks/useTeamData';
import DrawStage from './DrawStage';
import Sheet from './Sheet';

/** 大螢幕模式：全螢幕只放抽獎舞台，字放到最大，接投影機或電視用。跟手機看的是同一份資料，同樣會即時同步。 */
export default function DrawScreen({ draw, prizePhotos, onClose, onSettled }) {
  const { playerMap } = useTeamData();
  return (
    <Sheet
      full
      fit
      className="draw-screen fit-screen draw-fit"
      label="抽獎大螢幕"
      onClose={onClose}
      head={<div className="full-title"><strong>{draw.title}</strong><small>右上角 ✕ 可以離開</small></div>}
    >
      <DrawStage draw={draw} playerMap={playerMap} prizePhotos={prizePhotos} big onSettled={onSettled} />
    </Sheet>
  );
}
