import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DRAFT_STATUS } from '../lib/constants';
import { batteryCount, firstPickId, orderedTeams, teamIdOf } from '../lib/draft';
import { useTeamData } from '../hooks/useTeamData';
import Avatar from '../components/Avatar';
import PlayerSheet from '../components/PlayerSheet';
import ProfileEditSheet from '../components/ProfileEditSheet';
import SquadRecord from '../components/SquadRecord';
import TeamChip from '../components/TeamChip';

/**
 * 分隊頁籤：每個年度的戰績計分板（有輸入戰績才顯示）與兩隊名單，名單左右兩欄、隊長排第一個。標題右邊的下拉單選年度，預設是最新一份選完的。
 * 名單依背號排（不是選走的順序）：誰先被選、誰最後被選不是這裡要看的。
 */
export default function SquadPage() {
  const { drafts, season, players } = useTeamData();
  const [pickedId, setPickedId] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [editing, setEditing] = useState(false);

  // 只列開始選了的（設定中的選秀大家看不到），年度新的在前
  const options = drafts.filter((d) => d.status !== DRAFT_STATUS.setup)
    .sort((a, b) => String(b.year).localeCompare(String(a.year)));
  const draft = options.find((d) => d.id === pickedId) || season || options[0] || null;
  // 同一年有好幾份時，選項上多寫標題才分得出來
  const label = (d) => (options.filter((o) => o.year === d.year).length > 1 ? `${d.year} 年　${d.title}` : `${d.year} 年`);

  if (!draft) {
    return <><h2 className="page">分隊</h2><div className="notice">還沒有分隊。選秀完成後，兩隊的名單會出現在這裡。</div></>;
  }

  const live = draft.status === DRAFT_STATUS.live;
  const topId = firstPickId(draft); // 選秀狀元（第一手選的人），每一年各自一位
  const unassigned = players.filter((p) => teamIdOf(draft, p.id) == null);
  return (
    <>
      <div className="sec-row" style={{ marginTop: 6 }}>
        <h2 className="page" style={{ margin: 0 }}>分隊</h2>
        <select value={draft.id} onChange={(e) => setPickedId(e.target.value)} aria-label="選擇年度">
          {options.map((d) => <option key={d.id} value={d.id}>{label(d)}</option>)}
        </select>
      </div>

      {live && (
        <Link className="draw-banner" to="/draft">
          <span className="lamp-dot" aria-hidden="true" />
          <span className="t"><b>選秀進行中</b><small>先選到的人已經在名單裡，點進去看現場</small></span>
        </Link>
      )}

      <SquadRecord draft={draft} />

      <div className="squad-grid">
      {orderedTeams(draft).map((team) => {
        // 隊長排第一個，其餘照背號（players 本來就依背號排）
        const members = players.filter((p) => teamIdOf(draft, p.id) === team.id)
          .sort((x, y) => (y.id === team.captainId) - (x.id === team.captainId));
        const { pitcher, catcher } = batteryCount(members);
        return (
          <section className="card squad-team" key={team.id} aria-label={`${team.name}名單`}>
            <header className="squad-head">
              <TeamChip team={team} className="lg" />
              <span className="num">{members.length}<small> 人</small></span>
            </header>
            <div className="hint" style={{ margin: '4px 0 6px' }}>投手 {pitcher}　捕手 {catcher}</div>
            {members.map((p) => (
              <button type="button" className="srow" key={p.id} onClick={() => setOpenId(p.id)}>
                <Avatar player={p} size={34} />
                <span className="who">
                  <b>{p.nick}{p.id === team.captainId && <span className="tag role">隊長</span>}{p.id === topId && <span className="tag top">★ 狀元</span>}</b>
                  {/* 位置多的人在兩個位置之間換行，不要把「外野手」拆成「外野／手」 */}
                  <small>
                    {p.number != null && <span className="nw">#{p.number}　</span>}
                    {p.positions?.length
                      ? p.positions.map((pos, i) => <span className="nw" key={pos}>{pos}{i < p.positions.length - 1 ? '、' : ''}</span>)
                      : <span className="nw">位置未填</span>}
                  </small>
                </span>
              </button>
            ))}
            {members.length === 0 && <div className="hint">還沒有人。</div>}
          </section>
        );
      })}
      </div>

      {!live && unassigned.length > 0 && (
        <>
          <h3 className="sec">尚未分隊（{unassigned.length} 人）</h3>
          <div className="names">{unassigned.map((p) => <span key={p.id}>{p.nick}</span>)}</div>
          <p className="hint">沒有參加選秀、或選完之後才加入的人，由管理者補分隊。</p>
        </>
      )}

      {openId && <PlayerSheet playerId={openId} onClose={() => setOpenId(null)} onEdit={() => { setOpenId(null); setEditing(true); }} />}
      {editing && <ProfileEditSheet onClose={() => setEditing(false)} />}
    </>
  );
}
