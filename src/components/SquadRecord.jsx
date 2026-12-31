import { useState } from 'react';
import { dowLabel, md } from '../lib/dates';
import { orderedTeams } from '../lib/draft';
import { SQUAD_KINDS, gameResult, kindLabel, sortGames, standings } from '../lib/squad';

const ROWS = [...SQUAD_KINDS.map((k) => ({ key: k.key, label: k.label })), { key: 'total', label: '合計' }];

// 「3W1L」：數字用等寬數字，而且整張表的每一格都用同樣的版面（數字位數取全表最多的、有任何平手就每格都留平手的位置），
// 兩隊、三列的 W、L 才會上下對齊，出現兩位數（10W2L）也不會歪。不夠位數的前面補看不見的 0，有平手才顯示 T（沒平手的格子只是留空）
function Seg({ n, letter, digits, hidden }) {
  const s = String(n);
  return (
    <span className="rs" style={hidden ? { visibility: 'hidden' } : undefined}>
      {s.length < digits && <span aria-hidden="true" style={{ visibility: 'hidden' }}>{'0'.repeat(digits - s.length)}</span>}
      {s}{letter}
    </span>
  );
}

function Rec({ r, digits, withTie }) {
  if (r.w + r.l + r.t === 0) return '—';
  return (
    <span className="rec">
      <Seg n={r.w} letter="W" digits={digits} />
      <Seg n={r.l} letter="L" digits={digits} />
      {withTie && <Seg n={r.t} letter="T" digits={digits} hidden={r.t === 0} />}
    </span>
  );
}

/**
 * 分隊頁最上面的戰績計分板：兩隊並排，棒球、壘球、合計各一列（「1W0L」＝1 勝 0 敗，有平手才多一段 T）。
 * 底下可以展開看每一場的比數。戰績由管理者在管理頁「分隊」組輸入（存在選秀文件的 games），這份選秀還沒有任何戰績就不顯示。
 */
export default function SquadRecord({ draft }) {
  const [open, setOpen] = useState(false);
  const { rec, count } = standings(draft);
  if (count === 0) return null;
  const [a, b] = orderedTeams(draft); // 先選的那隊放左邊
  const teamName = (id) => draft.teams.find((t) => t.id === id)?.name;
  const list = sortGames(draft.games); // 新的在前
  const all = draft.teams.flatMap((t) => ROWS.map((row) => rec[t.id][row.key]));
  const digits = Math.max(1, ...all.flatMap((r) => [r.w, r.l, r.t].map((n) => String(n).length)));
  const withTie = all.some((r) => r.t > 0);
  const dense = digits >= 3 || (digits >= 2 && withTie); // 一格放不下就縮字，避免換行

  return (
    <section className="card squad-record" aria-label="分隊賽戰績">
      <table className={dense ? 'dense' : undefined}>
        <thead>
          <tr><th scope="col"><span className="sr-only">類別</span></th><th scope="col">{a.name}</th><th scope="col">{b.name}</th></tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key} className={row.key === 'total' ? 'total' : undefined}>
              <th scope="row">{row.label}</th>
              <td className="num"><Rec r={rec[a.id][row.key]} digits={digits} withTie={withTie} /></td>
              <td className="num"><Rec r={rec[b.id][row.key]} digits={digits} withTie={withTie} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <button type="button" className="btn small ghost sr-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? '收起對戰' : `看每一場對戰（共 ${count} 場）`}
      </button>
      {open && (
        <ul className="sr-games">
          {list.map((g) => {
            const r = gameResult(draft, g);
            if (!r) return null;
            return (
              <li key={g.id}>
                <div className="sr-when">{md(g.date)}（{dowLabel(g.date)}）<span className="chip team">{kindLabel(g.kind)}</span></div>
                <div className="sr-score">
                  <span className={r.winnerId === a.id ? 'win' : undefined}>{a.name} <b className="num">{r.scores[a.id]}</b></span>
                  <span aria-hidden="true">：</span>
                  <span className={r.winnerId === b.id ? 'win' : undefined}><b className="num">{r.scores[b.id]}</b> {b.name}</span>
                  <small>{r.winnerId ? `${teamName(r.winnerId)}勝` : '平手'}</small>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
