import DraftStage from './DraftStage';
import DraftTeams from './DraftTeams';
import Sheet from './Sheet';

/** 大螢幕模式：全螢幕黑底，舞台加上兩隊名單，字放到最大，接投影機用。跟手機看的是同一份資料，同樣即時同步。 */
export default function DraftScreen({ draft, playerMap, onClose }) {
  return (
    <Sheet
      full
      fit
      className="draw-screen fit-screen draft-screen"
      label="選秀大螢幕"
      onClose={onClose}
      head={<div className="full-title"><strong>{draft.title}</strong><small>右上角 ✕ 可以離開</small></div>}
    >
      <div className="draft-screen-grid">
        <DraftStage draft={draft} playerMap={playerMap} big />
        <DraftTeams draft={draft} playerMap={playerMap} big />
      </div>
    </Sheet>
  );
}
