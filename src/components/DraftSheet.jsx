import { useEffect, useRef, useState } from 'react';
import { attendingPlayerIds, createDraft, updateDraft } from '../lib/actions';
import { CAPTAIN_ROLE, DEFAULT_TEAMS, EVENT_TYPE } from '../lib/constants';
import { todayISO } from '../lib/dates';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import PlayerPicker from './PlayerPicker';
import Sheet from './Sheet';

/** 新增或編輯分隊選秀的設定（管理者）：標題、年度、兩隊的隊名與隊長；新增時直接勾選選秀名單。draft 為 null 代表新增。 */
export default function DraftSheet({ draft, onClose, onSaved }) {
  const { events, players } = useTeamData();
  const toast = useToast();
  const today = todayISO();
  // 年底（11、12 月）建立的，多半是明年一整年的分隊；年度只列「預設那年」和下一年這兩年
  const defaultYear = Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 11 ? 1 : 0);
  const yearOptions = [...new Set([defaultYear, defaultYear + 1, Number(draft?.year) || defaultYear])].sort((a, b) => a - b);
  const captains = players.filter((p) => p.role === CAPTAIN_ROLE).map((p) => p.id);

  // 預設勾選的名單來源：最近一場還沒過的聚會（尾牙），沒有就用最近辦過的一場；回覆「會到」「會遲到」的人
  const parties = events.filter((e) => e.type === EVENT_TYPE.party && e.status !== 'rain');
  const party = draft ? null : (parties.find((e) => e.date >= today) || [...parties].reverse()[0] || null);

  const [title, setTitle] = useState(draft?.title ?? `${defaultYear} 分隊選秀`);
  const [year, setYear] = useState(String(draft?.year || defaultYear));
  const [teams, setTeams] = useState(() => (draft?.teams?.length === 2 ? draft.teams : DEFAULT_TEAMS)
    .map((t, i) => ({ id: t.id, name: t.name, captainId: t.captainId || (draft ? '' : captains[i] || '') })));
  // 新增時：先全部勾選，尾牙（聚會）的回覆載入後換成回覆會到、會遲到的人（使用者已經動手勾過就不蓋掉）
  const [picked, setPicked] = useState(() => new Set(players.map((p) => p.id)));
  const touched = useRef(false);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!party) return undefined;
    let alive = true;
    attendingPlayerIds(party.id).then((ids) => {
      if (!alive || touched.current || ids.size === 0) return;
      setPicked(ids);
    }).catch((error) => console.error(error)); // 讀不到就維持全部勾選
    return () => { alive = false; };
  }, [party?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const setTeam = (i, field) => (value) => setTeams((arr) => arr.map((t, j) => (j === i ? { ...t, [field]: value } : t)));
  // 標題還是照年度自動產生的那句，就跟著年度換
  const changeYear = (value) => {
    if (title === `${year} 分隊選秀`) setTitle(`${value} 分隊選秀`);
    setYear(value);
  };
  const captainSet = new Set(teams.map((t) => t.captainId).filter(Boolean));
  const candidates = players.filter((p) => !captainSet.has(p.id));

  async function submit() {
    const t = title.trim();
    const list = teams.map((x) => ({ id: x.id, name: x.name.trim(), captainId: x.captainId }));
    const problem = !t ? '請填寫標題'
      : list.some((x) => !x.name) ? '請填兩隊的隊名'
        : list[0].name === list[1].name ? '兩隊的隊名不能一樣'
          : list.some((x) => !x.captainId) ? '請選兩隊的隊長'
            : list[0].captainId === list[1].captainId ? '兩隊的隊長不能是同一個人'
              : '';
    if (problem) return setErr(problem);
    setErr('');
    setSaving(true);
    try {
      if (draft) {
        // 回傳寫入後的狀態，選秀頁先用這份（即時連線卡住時畫面才不會停在舊設定，見 actions.js 的 mutateDoc）
        const next = await updateDraft(draft.id, { title: t, year, teams: list });
        if (next) onSaved?.(next);
      } else {
        await createDraft({ title: t, year, teams: list, playerIds: candidates.filter((p) => picked.has(p.id)).map((p) => p.id) });
      }
      toast(draft ? '已儲存' : '已建立選秀');
      onClose();
    } catch (error) {
      console.error(error);
      setErr(`儲存失敗：${error.message || error.code}`);
      setSaving(false);
    }
  }

  return (
    <Sheet label={draft ? '編輯選秀設定' : '新增選秀'} onClose={onClose}>
      <h2>{draft ? `編輯「${draft.title}」` : '新增分隊選秀'}</h2>
      <div className="card">
        <div className="row2">
          <div className="field">
            <label htmlFor="dt-title">標題</label>
            <input id="dt-title" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="dt-year">年度</label>
            <select id="dt-year" value={year} onChange={(e) => changeYear(e.target.value)}>
              {yearOptions.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
        </div>

        {teams.map((t, i) => (
          <div className="field team-form" key={t.id}>
            <label htmlFor={`dt-name-${i}`}>第 {i + 1} 隊隊名</label>
            <input id={`dt-name-${i}`} value={t.name} maxLength={8} onChange={(e) => setTeam(i, 'name')(e.target.value)} />
            <label htmlFor={`dt-cap-${i}`} style={{ marginTop: 10 }}>隊長</label>
            <select id={`dt-cap-${i}`} value={t.captainId} onChange={(e) => setTeam(i, 'captainId')(e.target.value)}>
              <option value="">請選擇</option>
              {players.map((p) => <option key={p.id} value={p.id}>{p.nick}（{p.name}{p.role ? `・${p.role}` : ''}）</option>)}
            </select>
          </div>
        ))}
        <p className="hint" style={{ marginTop: -4, marginBottom: draft ? 12 : 0 }}>隊長一開始就在自己的隊，不進選秀名單。預設由兩位副隊長擔任。</p>

        {!draft && (
          <>
            <h3 className="sec" style={{ margin: '16px 0 8px' }}>選秀名單</h3>
            <PlayerPicker
              players={candidates}
              picked={picked}
              onChange={(s) => { touched.current = true; setPicked(s); }}
              note="（不含隊長）"
            />
          </>
        )}

        {err && <div className="err" style={{ marginTop: 12 }}>{err}</div>}
        <button className="btn" style={{ marginTop: 14 }} onClick={submit} disabled={saving}>{saving ? '儲存中…' : draft ? '儲存' : '建立選秀'}</button>
      </div>
    </Sheet>
  );
}
