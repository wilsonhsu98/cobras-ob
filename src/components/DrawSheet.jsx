import { useRef, useState } from 'react';
import { createDraw, savePrizePhotos, updateDraw } from '../lib/actions';
import { EVENT_TYPE } from '../lib/constants';
import { md, todayISO } from '../lib/dates';
import { drawnCount, newId } from '../lib/draw';
import { imageToPrizeDataUrl } from '../lib/image';
import { usePrizePhotos } from '../hooks/usePrizePhotos';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import CropSheet from './CropSheet';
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
  // 獎項圖：已存的（photos，晚一點才載入）加上這次編輯的（edits：key → 新圖的資料網址，null＝移除）。
  // 只記有改的，這樣已存的圖晚到也不會蓋掉使用者剛選的
  const photos = usePrizePhotos(draw?.id);
  const [edits, setEdits] = useState({});
  const fileRef = useRef(null);
  const pickKey = useRef(null); // 正在幫哪個獎項選圖
  const [cropFile, setCropFile] = useState(null); // 選好、等著裁切的圖
  const picOf = (p) => (p.key in edits ? edits[p.key] : photos.get(p.id)) || '';

  function pickPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = ''; // 讓同一張圖可以再選一次
    if (file) setCropFile(file);
  }

  // 失敗要丟出去，CropSheet 才會留著讓人再試
  async function cropPhoto(area) {
    try {
      const url = await imageToPrizeDataUrl(cropFile, area);
      setEdits((m) => ({ ...m, [pickKey.current]: url }));
      setErr('');
    } catch (error) {
      console.error(error);
      toast('這張圖無法使用，請換一張');
      throw error;
    }
  }

  const setPrize = (key, field) => (e) => setPrizes((arr) => arr.map((p) => (p.key === key ? { ...p, [field]: e.target.value } : p)));
  const removePrize = (key) => setPrizes((arr) => arr.filter((p) => p.key !== key));
  // 往上（dir = -1）或往下（+1）換一格。圖片的編輯記在 key 上、id 不變，所以換位置不影響圖與已抽的紀錄
  const movePrize = (key, dir) => setPrizes((arr) => {
    const i = arr.findIndex((p) => p.key === key);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return arr;
    const next = [...arr];
    [next[i], next[j]] = [next[j], next[i]];
    return next;
  });
  const drawn = (p) => (draw && p.id ? drawnCount(draw, p.id) : 0); // 已經抽出幾位（有得主的獎項不能刪、數量不能少於已抽的）

  async function submit() {
    const t = title.trim();
    const list = prizes.map((p) => ({ key: p.key, id: p.id || newId(), name: p.name.trim(), qty: Number(p.qty), drawn: drawn(p) })).filter((p) => p.name);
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
    // 獎項圖的異動：有選新圖的寫入；移除的、以及整個獎項被刪掉的，把舊圖刪掉
    const set = {};
    const remove = [];
    list.forEach((p) => {
      const e = edits[p.key];
      if (e) set[p.id] = e;
      else if (e === null && photos.has(p.id)) remove.push(p.id);
    });
    (draw?.prizes || []).forEach((old) => { if (!list.some((p) => p.id === old.id) && photos.has(old.id)) remove.push(old.id); });
    try {
      let drawId = draw?.id;
      if (draw) {
        // 回傳寫入後的狀態，抽獎頁先用這份（即時連線卡住時，畫面才不會停在舊的獎項設定，見 actions.js 的 mutateDraw）
        const next = await updateDraw(draw.id, { title: t, prizes: clean, oncePerPerson: once });
        if (next) onSaved?.(next);
      } else {
        drawId = await createDraw({
          title: t, prizes: clean, oncePerPerson: once,
          eventId: source === ALL ? null : source, playerIds: players.map((p) => p.id),
        });
      }
      // 獎項設定已經存好了；圖片另外寫，失敗時不要讓人重按「儲存」（新增會變成建立兩份抽獎），改成提示去重傳
      let photoFailed = false;
      try { await savePrizePhotos(drawId, { set, remove }); } catch (error) { console.error(error); photoFailed = true; }
      toast(photoFailed ? '獎項已儲存，但圖片沒存成功，請再開一次「獎項設定」重傳' : draw ? '已儲存' : '已建立抽獎');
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
              <div className="prize-head">
                <span>獎項 {i + 1}</span>
                <span className="mv">
                  <button type="button" className="btn small ghost" onClick={() => movePrize(p.key, -1)} disabled={i === 0} aria-label={`獎項 ${i + 1} 往上移`}>↑</button>
                  <button type="button" className="btn small ghost" onClick={() => movePrize(p.key, 1)} disabled={i === prizes.length - 1} aria-label={`獎項 ${i + 1} 往下移`}>↓</button>
                  <button type="button" className="btn small ghost" onClick={() => removePrize(p.key)} disabled={drawn(p) > 0} aria-label={`刪除獎項 ${i + 1}`}>✕</button>
                </span>
              </div>
              <div className="item-row">
                <input className="nm" value={p.name} onChange={setPrize(p.key, 'name')} placeholder="獎項，例如：iPad" aria-label={`獎項 ${i + 1} 名稱`} />
                <input className="qty" type="number" inputMode="numeric" min="1" value={p.qty} onChange={setPrize(p.key, 'qty')} aria-label={`獎項 ${i + 1} 數量`} />
              </div>
              <div className="prize-pic">
                {picOf(p) ? <img src={picOf(p)} alt={`獎項 ${i + 1} 圖片預覽`} /> : <div className="empty">沒有圖</div>}
                <button type="button" className="btn small ghost" onClick={() => { pickKey.current = p.key; fileRef.current?.click(); }}>
                  {picOf(p) ? '換圖片' : '加圖片'}
                </button>
                {picOf(p) && <button type="button" className="btn small ghost" onClick={() => setEdits((m) => ({ ...m, [p.key]: null }))}>移除圖片</button>}
              </div>
              {drawn(p) > 0 && <p className="hint" style={{ marginTop: -4, marginBottom: 8 }}>已經抽出 {drawn(p)} 位，不能刪除。</p>}
            </div>
          ))}
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />
          <button type="button" className="btn small ghost" onClick={() => setPrizes((arr) => [...arr, { key: newId(), id: null, name: '', qty: '1' }])}>＋ 新增獎項</button>
          <p className="hint">數量大於 1 的獎項，會一位一位抽。圖片選填，抽到這個獎項時會顯示在舞台上方。用 ↑↓ 調整順序：抽獎頁的獎項照這個順序排，目前的獎項抽完後也會依序接著抽下一個。</p>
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
      {cropFile && (
        <CropSheet file={cropFile} title="調整圖片" aspect={4 / 3} onConfirm={cropPhoto} onClose={() => setCropFile(null)} />
      )}
    </Sheet>
  );
}
