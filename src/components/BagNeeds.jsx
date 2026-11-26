import { useState } from 'react';
import { bagsFor, bagState } from '../lib/bags';
import { useAuth } from '../hooks/useAuth';
import { useTeamData } from '../hooks/useTeamData';
import TakeoverSheet from './TakeoverSheet';

const MARK = { yes: '✓', late: '△', no: '✕', none: '？', nobody: '✕' };

function statusText(state, who, mine) {
  switch (state) {
    case 'yes': return `${who}會到`;
    case 'late': return `${who}會遲到，球具會晚到`;
    case 'no': return mine ? '你回覆不會到，請在活動前把球具轉交給會到的人' : `${who}不會到，請在活動前轉交`;
    case 'nobody': return '目前沒有保管人';
    default: return `${who}還沒回覆`;
  }
}

/**
 * 活動視窗的「必帶球具」：這場活動類型要帶的袋子。球具不另外簽到，到不到看保管人對這場的回覆。
 * 保管人不會到的（紅框），會到的人可以當場按「我來保管」接手；管理者也能直接指定保管人。
 * byPlayer：這場活動的出席紀錄（Map：playerId → 文件）。
 */
export default function BagNeeds({ event, byPlayer }) {
  const { bags, me, playerMap, nickOf } = useTeamData();
  const { admin } = useAuth();
  const [sheet, setSheet] = useState(null); // { bag, assign }
  const need = bagsFor(bags, event);
  if (!need.length) return null;

  return (
    <>
      <h3 className="sec">必帶球具（{need.length} 項）</h3>
      <div className="need">
        {need.map((b) => {
          const state = bagState(b, byPlayer, playerMap);
          const mine = b.holderId === me?.id;
          const risk = state === 'no' || state === 'nobody';
          return (
            <div className={`need-card ${state}`} key={b.id}>
              <div className="need-name">{b.name}{mine && <span className="chip mine">你保管</span>}</div>
              <div className="need-status">
                <span aria-hidden="true">{MARK[state]}</span> {statusText(state, mine ? '你' : nickOf(b.holderId), mine)}
              </div>
              {risk && me && (!mine || admin) && (
                <div className="need-actions">
                  {!mine && <button className="btn small" onClick={() => setSheet({ bag: b, assign: false })}>我來保管</button>}
                  {admin && <button className="btn small ghost" onClick={() => setSheet({ bag: b, assign: true })}>指定保管人</button>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {sheet && <TakeoverSheet bag={sheet.bag} assign={sheet.assign} onClose={() => setSheet(null)} />}
    </>
  );
}
