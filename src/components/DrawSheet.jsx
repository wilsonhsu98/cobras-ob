import { useState } from 'react';
import { createDraw, updateDraw } from '../lib/actions';
import { EVENT_TYPE } from '../lib/constants';
import { md, todayISO } from '../lib/dates';
import { drawnCount, newId } from '../lib/draw';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import Sheet from './Sheet';

// 現場名單的來源：選項值 'all' ＝全部球員，其他是聚會活動的 id（用那場回覆「會到」「會遲到」的人）
const ALL = 'all';

/** 新增或編輯尾牙抽獎（管理者）。draw 為 null 代表新增。獎項順序就是抽獎頁上選獎項的順序。 */
export default function DrawSheet({ draw, onClose, onSaved }) {
  const { events, players } = useTeamData();
  const toast = useToast();
  const today = todayISO();
  const parties = events.filter((e) => e.type === EVENT_TYPE.party && e.status !== 'rain');
  // 預設用最近一場還沒過的聚會；沒有就用最近辦過的一場；都沒有就是全部球員
  const defaultSource = (parties.find((e) => e.date >= today) || [...parties].reverse()[0])?.id ?? ALL;

  const [title, setTitle] = useState(draw?.title ?? `${today.slice(0, 4)} 尾牙抽獎`);
  const [source, setSource] = useState(defaultSource);
  const [once, setOnce] = useState(draw?.oncePerPerson ?? true);
  // key 只給畫面用（輸入時不會因為 id 還沒有而整列重建）；id 是存進資料庫的代號，新增的獎項到儲存時才發
  const [prizes, setPrizes] = useState(() => (
    draw?.prizes?.length
      ? draw.prizes.map((p) => ({ key: p.id, id: p.id, name: p.name, qty: String(p.qty) }))
      : [{ key: newId(), id: null, name: '', qty: '1' }]
  ));
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const setPrize = (key, field) => (e) => setPrizes((arr) => arr.map((p) => (p.key === key ? { ...p, [field]: e.target.value } : p)));
  const removePrize = (key) => setPrizes((arr) => arr.filter((p) => p.key !== key));
  const drawn = (p) => (draw && p.id ? drawnCount(draw, p.id) : 0); // 已經抽出幾位（有得主的獎項不能刪、數量不能少於已抽的）

  async function submit() {
    const t = title.trim();
    const list = prizes.map((p) => ({ id: p.id || newId(), name: p.name.trim(), qty: Number(p.qty), drawn: drawn(p) })).filter((p) => p.name);
    const problem = !t ? '請填寫標題'
      : !list.length ? '請至少填一個獎項'
        : list.some((p) => !Number.isInteger(p.qty) || p.qty < 1) ? '數量要是 1 以上的整數'
          : list.some((p) => p.qty < p.drawn) ? `「${list.find((p) => p.qty < p.drawn).name}」已經抽出 ${list.find((p) => p.qty < p.drawn).drawn} 位，數量不能比這個少`
            : new Set(list.map((p) => p.name)).size !== list.length ? '獎項名稱不能重複'
              : draw && draw.prizes.some((p) => drawnCount(draw, p.id) > 0 && !list.some((x) => x.id === p.id))
                ? '已經有得主的獎項不能刪除（要重來請用「清除抽獎結果」）'
                : '';
    if (problem) return setErr(problem);
    setErr('');
    setSaving(true);
    const clean = list.map(({ id, name, qty }) => ({ id, name, qty }));
    try {
      if (draw) {
        // 回傳寫入後的狀態，抽獎頁先用這份（即時連線卡住時，畫面才不會停在舊的獎項設定，見 actions.js 的 mutateDraw）
        const next = await updateDraw(draw.id, { title: t, prizes: clean, oncePerPerson: once });
        if (next) onSaved?.(next);
      } else {
        await createDraw({
          title: t, prizes: clean, oncePerPerson: once,
          eventId: source === ALL ? null : source, playerIds: players.map((p) => p.id),
        });
      }
      toast(draw ? '已儲存' : '已建立抽獎');
      onClose();
    } catch (error) {
      console.error(error);
      setErr(`儲存失敗：${error.code || error.message}`);
      setSaving(false);
    }
  }

  return (
    <Sheet label={draw ? '編輯抽獎' : '新增抽獎'} onClose={onClose}>
      <h2>{draw ? `編輯「${draw.title}」` : '新增抽獎'}</h2>
      <div className="card">
        <div className="field">
          <label htmlFor="dr-title">標題</label>
          <input id="dr-title" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>

        <div className="field">
          <label>獎項與數量</label>
          {prizes.map((p, i) => (
            <div key={p.key}>
              <div className="item-row">
                <input className="nm" value={p.name} onChange={setPrize(p.key, 'name')} placeholder="獎項，例如：iPad" aria-label={`獎項 ${i + 1} 名稱`} />
                <input className="qty" type="number" inputMode="numeric" min="1" value={p.qty} onChange={setPrize(p.key, 'qty')} aria-label={`獎項 ${i + 1} 數量`} />
                <button type="button" className="btn small ghost" onClick={() => removePrize(p.key)} disabled={drawn(p) > 0} aria-label={`刪除獎項 ${i + 1}`}>✕</button>
              </div>
              {drawn(p) > 0 && <p className="hint" style={{ marginTop: -4, marginBottom: 8 }}>已經抽出 {drawn(p)} 位，不能刪除。</p>}
            </div>
          ))}
          <button type="button" className="btn small ghost" onClick={() => setPrizes((arr) => [...arr, { key: newId(), id: null, name: '', qty: '1' }])}>＋ 新增獎項</button>
          <p className="hint">數量大於 1 的獎項，會一位一位抽。</p>
        </div>

        <label className="check">
          <input type="checkbox" checked={once} onChange={(e) => setOnce(e.target.checked)} />
          一人限中一次（中過獎的人不會再被抽到）
        </label>

        {!draw && (
          <div className="field">
            <label htmlFor="dr-source">現場名單從哪裡來</label>
            <select id="dr-source" value={source} onChange={(e) => setSource(e.target.value)}>
              {parties.map((e) => <option key={e.id} value={e.id}>{md(e.date)} {e.title}（回覆會到、會遲到的人）</option>)}
              <option value={ALL}>全部球員（{players.length} 人）</option>
            </select>
            <p className="hint">建立後，開抽前還可以在「編輯現場名單」勾掉沒到的人。</p>
          </div>
        )}

        {err && <div className="err">{err}</div>}
        <button className="btn" onClick={submit} disabled={saving}>{saving ? '儲存中…' : draw ? '儲存' : '建立抽獎'}</button>
      </div>
    </Sheet>
  );
}
