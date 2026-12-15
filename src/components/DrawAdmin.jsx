import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { deleteDraw, resetDraw } from '../lib/actions';
import { drawnCount, validWinners } from '../lib/draw';
import { DRAW_PHASE } from '../lib/constants';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import DrawPoolSheet from './DrawPoolSheet';
import DrawSheet from './DrawSheet';
import RowMenu from './RowMenu';

/** 管理頁「抽獎」那一組：設定尾牙抽獎（獎項、現場名單）。實際開抽在 /draw 頁。最新建立的那份就是目前的抽獎。 */
export default function DrawAdmin() {
  const { draws, draw: current } = useTeamData();
  const toast = useToast();
  const navigate = useNavigate();
  const [sheet, setSheet] = useState(null); // { kind: 'edit' | 'pool', id }，id 為 null 的 edit 代表新增。存 id、不存文件：視窗開著時資料變了，要拿到最新的

  const target = sheet?.id ? draws.find((d) => d.id === sheet.id) : null;

  const run = async (fn, okMsg) => {
    try { await fn(); toast(okMsg); } catch (e) { console.error(e); toast(`操作失敗：${e.code || e.message}`); }
  };

  return (
    <>
      <div className="sec-row">
        <h3 className="sec">尾牙抽獎</h3>
        <button className="btn small" onClick={() => setSheet({ kind: 'edit', id: null })}>＋ 新增抽獎</button>
      </div>

      {current && (
        <Link className="btn" to="/draw" style={{ marginBottom: 12 }}>
          前往抽獎頁（主持人用）
        </Link>
      )}

      <div className="card">
        {draws.length === 0 && <div className="hint">還沒有抽獎。按「新增抽獎」設定獎項與現場名單。</div>}
        {draws.map((d) => {
          const total = d.prizes.reduce((n, p) => n + p.qty, 0);
          const drawn = d.prizes.reduce((n, p) => n + drawnCount(d, p.id), 0);
          const live = d.phase === DRAW_PHASE.spinning;
          return (
            <div className="mrow" key={d.id}>
              <div className="t">
                <b>{d.title}{d.id === current?.id && <> <span className="chip gather">目前使用</span></>}{d.open && <> <span className="chip t-party">進行中</span></>}</b>
                <div>獎項 {d.prizes.length} 項（共 {total} 個）　已抽 {drawn} 個</div>
                <div>現場名單 {d.pool.length} 人{d.oncePerPerson ? '　一人限中一次' : ''}</div>
              </div>
              <RowMenu
                title={d.title}
                actions={[
                  ...(d.id === current.id ? [{ label: '前往抽獎頁', onSelect: () => navigate('/draw') }] : []),
                  { label: '編輯獎項與設定', onSelect: () => setSheet({ kind: 'edit', id: d.id }) },
                  { label: '編輯現場名單', onSelect: () => setSheet({ kind: 'pool', id: d.id }) },
                  ...(validWinners(d).length > 0 ? [{
                    label: '清除抽獎結果',
                    danger: true,
                    onSelect: () => {
                      if (live) { toast('正在抽獎中，揭曉後再清除'); return; }
                      if (confirm(`清除「${d.title}」所有得獎紀錄重來？獎項與名單保留，已經不在名單的人要自己加回去。`)) run(() => resetDraw(d.id), '已清除抽獎結果');
                    },
                  }] : []),
                  {
                    label: '刪除抽獎',
                    danger: true,
                    onSelect: () => {
                      if (live) { toast('正在抽獎中，揭曉後再刪除'); return; }
                      if (confirm(`確定刪除「${d.title}」？獎項、名單與得獎紀錄都會一起刪除。`)) run(() => deleteDraw(d.id), '已刪除抽獎');
                    },
                  },
                ]}
              />
            </div>
          );
        })}
      </div>
      <p className="hint">
        開抽前先在這裡設定好獎項與現場名單；當天到「抽獎頁」按「開始抽獎」，首頁就會出現入口，大家的手機可以同步看到抽獎過程與結果。
      </p>

      {sheet?.kind === 'edit' && (!sheet.id || target) && <DrawSheet draw={target || null} onClose={() => setSheet(null)} />}
      {sheet?.kind === 'pool' && target && <DrawPoolSheet draw={target} onClose={() => setSheet(null)} />}
    </>
  );
}
