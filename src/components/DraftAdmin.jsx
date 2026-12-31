import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteDraft, resetDraft } from '../lib/actions';
import { DRAFT_STATUS } from '../lib/constants';
import { orderedTeams, rosterIds } from '../lib/draft';
import { useAuth } from '../hooks/useAuth';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import DraftMoveSheet from './DraftMoveSheet';
import DraftPoolSheet from './DraftPoolSheet';
import DraftSheet from './DraftSheet';
import RowMenu from './RowMenu';
import SquadGamesSheet from './SquadGamesSheet';
import TeamChip from './TeamChip';

const STATUS_LABEL = { setup: '設定中', live: '進行中', done: '已完成' };

/** 管理頁「分隊」那一組：設定分隊選秀（隊長、選秀名單）、選完後補分隊與輸入分隊戰績。實際選人在 /draft 頁。最新建立的那份就是目前的選秀。 */
export default function DraftAdmin() {
  const { drafts, draft: current } = useTeamData();
  const { playerId } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState(null); // { kind: 'edit' | 'pool' | 'moves' | 'games', id }，id 為 null 的 edit 代表新增。存 id、不存文件：視窗開著時資料變了，要拿到最新的

  const target = sheet?.id ? drafts.find((d) => d.id === sheet.id) : null;

  const run = async (fn, okMsg) => {
    try { await fn(); toast(okMsg); } catch (e) { console.error(e); toast(`操作失敗：${e.message || e.code}`); }
  };

  return (
    <>
      <div className="sec-row">
        <h3 className="sec">分隊選秀</h3>
        <button className="btn small" onClick={() => setSheet({ kind: 'edit', id: null })}>＋ 新增選秀</button>
      </div>

      {current && (
        <Link className="btn" to="/draft" style={{ marginBottom: 12 }}>
          前往選秀頁（主持人用）
        </Link>
      )}

      <div className="card">
        {drafts.length === 0 && <div className="hint">還沒有選秀。按「新增選秀」設定兩隊的隊長與選秀名單。</div>}
        {drafts.map((d) => (
          <div className="mrow" key={d.id}>
            <div className="t">
              <b>{d.title}{d.id === current?.id && <> <span className="chip gather">目前使用</span></>}{d.status === DRAFT_STATUS.live && <> <span className="chip t-party">進行中</span></>}</b>
              <div>{d.year} 年　{STATUS_LABEL[d.status]}　{orderedTeams(d).map((t) => <span key={t.id}><TeamChip team={t} /> </span>)}</div>
              <div>
                {d.status === DRAFT_STATUS.setup
                  ? `選秀名單 ${d.pool.length} 人`
                  : `已選 ${d.picks.length}／${d.pool.length} 人${d.status === DRAFT_STATUS.done ? `（${orderedTeams(d).map((t) => `${t.name} ${rosterIds(d, t.id).length}`).join('、')}）　對戰 ${d.games.length} 場` : ''}`}
              </div>
            </div>
            <RowMenu
              title={d.title}
              actions={[
                ...(d.id === current?.id ? [{ label: '前往選秀頁', onSelect: () => navigate('/draft') }] : []),
                ...(d.status === DRAFT_STATUS.setup ? [
                  { label: '編輯設定（隊名、隊長）', onSelect: () => setSheet({ kind: 'edit', id: d.id }) },
                  { label: '編輯選秀名單', onSelect: () => setSheet({ kind: 'pool', id: d.id }) },
                ] : []),
                ...(d.status === DRAFT_STATUS.done ? [
                  { label: '輸入分隊戰績', onSelect: () => setSheet({ kind: 'games', id: d.id }) },
                  { label: '補分隊／調隊', onSelect: () => setSheet({ kind: 'moves', id: d.id }) },
                ] : []),
                ...(d.status !== DRAFT_STATUS.setup ? [{
                  label: '重新來過（清除選秀結果）',
                  danger: true,
                  onSelect: () => {
                    if (confirm(`清除「${d.title}」的選秀紀錄與調動重來？${d.games.length ? `已輸入的 ${d.games.length} 場分隊戰績也會一起清掉。` : ''}隊長與選秀名單保留。`)) run(() => resetDraft(d.id), '已清除，可以重新開始');
                  },
                }] : []),
                {
                  label: '刪除選秀',
                  danger: true,
                  onSelect: () => {
                    if (confirm(`確定刪除「${d.title}」？選秀紀錄與兩隊名單都會一起刪除。`)) run(() => deleteDraft(d.id), '已刪除選秀');
                  },
                },
              ]}
            />
          </div>
        ))}
      </div>
      <p className="hint">
        選秀前先在這裡設定好隊長與選秀名單；當天到「選秀頁」按「開始選秀」，首頁就會出現入口，大家的手機可以同步看到每一手。選完後兩隊名單會出現在「分隊」頁籤。
      </p>

      {sheet?.kind === 'edit' && (!sheet.id || target) && <DraftSheet draft={target || null} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'pool' && target && <DraftPoolSheet draft={target} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'moves' && target && <DraftMoveSheet draft={target} byId={playerId} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'games' && target && <SquadGamesSheet draft={target} byId={playerId} onClose={() => setSheet(null)} />}
    </>
  );
}
