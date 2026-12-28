import { useState } from 'react';
import { setDraftPool } from '../lib/actions';
import { captainIds } from '../lib/draft';
import { useTeamData } from '../hooks/useTeamData';
import { useToast } from '../hooks/useToast';
import PlayerPicker from './PlayerPicker';
import Sheet from './Sheet';

/** 編輯分隊選秀的選秀名單（管理者）：勾選的人才會被選到，跟抽獎的現場名單一樣。兩位隊長不在名單裡。 */
export default function DraftPoolSheet({ draft, onClose, onSaved }) {
  const { players } = useTeamData();
  const toast = useToast();
  const captains = captainIds(draft);
  const candidates = players.filter((p) => !captains.includes(p.id));
  const [picked, setPicked] = useState(() => new Set(draft.pool));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');

  async function save() {
    setSaving(true);
    setErr('');
    try {
      // 依球員順序存，不管勾選的先後
      const next = await setDraftPool(draft.id, candidates.filter((p) => picked.has(p.id)).map((p) => p.id));
      if (next) onSaved?.(next);
      toast('已儲存選秀名單');
      onClose();
    } catch (error) {
      console.error(error);
      setErr(`儲存失敗：${error.message || error.code}`);
      setSaving(false);
    }
  }

  return (
    <Sheet label="編輯選秀名單" onClose={onClose}>
      <h2>選秀名單</h2>
      <p className="hint" style={{ marginTop: -6 }}>勾選的人才會被選到。不在名單裡的人，選完之後可以用「補分隊」放進任一隊。兩位隊長不用勾。</p>
      <PlayerPicker players={candidates} picked={picked} onChange={setPicked} note="（不含隊長）" />
      {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}
      <button className="btn" style={{ marginTop: 14 }} onClick={save} disabled={saving}>{saving ? '儲存中…' : '儲存名單'}</button>
    </Sheet>
  );
}
