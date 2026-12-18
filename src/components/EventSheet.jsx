import { useState } from 'react';
import { BATTERY_CHECK_TYPES, EVENT_TYPE_LABEL, minPlayers, RSVP_LABEL } from '../lib/constants';
import { downloadIcs, googleCalendarUrl } from '../lib/calendar';
import { dowLabel, isPastEvent, md } from '../lib/dates';
import { GATHER_LEAD } from '../lib/gather';
import { liffUrl, openExternal } from '../lib/liff';
import { countRsvp, coverage, mustRespond } from '../lib/stats';
import { useAuth } from '../hooks/useAuth';
import { useEventAttendance } from '../hooks/useEventAttendance';
import { useTeamData } from '../hooks/useTeamData';
import BagNeeds from './BagNeeds';
import EventTitle from './EventTitle';
import LineupSheet from './LineupSheet';
import RsvpButtons from './RsvpButtons';
import Sheet from './Sheet';

const mapUrl = (place) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;

// 切換場次時的提示文字，例如「下一場：12/19 2027 光復聯盟 春季聯賽」
const neighborLabel = (word, e) => (e ? `${word}：${md(e.date)} ${e.title}` : `沒有${word}了`);

/** onNavigate(eventId)：有給的話，視窗可以切到時間順序上的前一場／下一場（手機左右滑動、桌機按箭頭或方向鍵） */
export default function EventSheet({ eventId, onClose, onNavigate }) {
  const { events } = useTeamData();
  const [dir, setDir] = useState(null); // 最近一次切換的方向，決定內容從哪一邊滑進來
  const idx = events.findIndex((e) => e.id === eventId);
  if (idx < 0) return null;
  const event = events[idx];
  const prev = events[idx - 1];
  const next = events[idx + 1];

  const go = (target, d) => { setDir(d); onNavigate(target.id); };
  const nav = onNavigate ? {
    onPrev: prev ? () => go(prev, 'prev') : null,
    onNext: next ? () => go(next, 'next') : null,
    prevLabel: neighborLabel('上一場', prev),
    nextLabel: neighborLabel('下一場', next),
  } : undefined;

  const head = (
    <>
      <span className={`chip t-${event.type}`}>{EVENT_TYPE_LABEL[event.type]}</span>
      {event.status === 'rain' && <span className="chip rain">雨天取消</span>}
    </>
  );

  return (
    <Sheet label={event.title} onClose={onClose} head={head} nav={nav}>
      {/* key＝活動：換場時整塊重新掛上去，出席資料的訂閱也跟著重來，不會短暫顯示上一場的名單 */}
      <EventBody key={event.id} event={event} slide={dir} />
    </Sheet>
  );
}

function EventBody({ event, slide }) {
  const { players, me, myAttendance, gatherOf } = useTeamData();
  const { admin } = useAuth();
  const [lineupOpen, setLineupOpen] = useState(false);
  const { data: attendance, loading } = useEventAttendance(event.id);

  const past = isPastEvent(event);
  const gather = !past && gatherOf(event); // 當天該場地的第一場比賽才有
  const rain = event.status === 'rain';
  const byPlayer = new Map(attendance.map((a) => [a.playerId, a]));
  const c = countRsvp(attendance, players);
  const cv = coverage(attendance, players);
  const need = minPlayers(event.type);
  // 出席名單還沒收到第一批資料時先不畫：不然剛切過來會閃一下「全部尚未回覆」
  const waiting = <p className="hint">讀取出席名單中…</p>;

  const Names = ({ list, empty = '—' }) => (
    <div className="names">
      {list.length ? list.map((p) => <span key={p.id}>{p.nick}</span>) : <span>{empty}</span>}
    </div>
  );

  return (
    <div className={slide ? `slide-${slide}` : undefined}>
      <h2><EventTitle event={event} /></h2>
      {rain && <div className="banner">這場活動因雨取消</div>}
      <dl className="kv">
        <dt>日期</dt><dd>{md(event.date)}（{dowLabel(event.date)}）</dd>
        <dt>時間</dt><dd>{event.start}–{event.end}</dd>
        {gather && <><dt>集合</dt><dd className="gather"><span className="num">{gather}</span>（開賽前 {GATHER_LEAD}）</dd></>}
        <dt>地點</dt><dd>{event.place}<br /><a href={mapUrl(event.place)} target="_blank" rel="noopener noreferrer">開啟 Google 地圖</a></dd>
        {event.opponent && <><dt>對手</dt><dd>{event.opponent}</dd></>}
        <dt>球衣</dt><dd>{event.jersey || '—'}</dd>
        {event.note && <><dt>備註</dt><dd className="note">{event.note}</dd></>}
      </dl>

      {!past && !rain && !loading && <BagNeeds event={event} byPlayer={byPlayer} />}

      {!past && !rain && (
        <>
          <h3 className="sec">加到手機行事曆</h3>
          <div className="cal-add">
            <button className="btn small ghost" onClick={() => openExternal(googleCalendarUrl(event, liffUrl()))}>Google 行事曆</button>
            <button className="btn small ghost" onClick={() => downloadIcs(event, liffUrl())}>iPhone／其他（.ics）</button>
          </div>
          <p className="hint">存進去是一份複本，之後改時間或雨天取消不會同步。</p>
        </>
      )}

      {past ? (
        loading ? waiting : (
          <>
            {(() => {
              // 已結束的活動只看實際有來的人：會到、會遲到（沒人會遲到就不顯示那一組）
              const yesList = players.filter((p) => byPlayer.get(p.id)?.rsvp === 'yes');
              const lateList = players.filter((p) => byPlayer.get(p.id)?.rsvp === 'late');
              return (
                <>
                  <h3 className="sec">會到（{yesList.length} 人）</h3>
                  <Names list={yesList} empty="沒有人回覆會到" />
                  {lateList.length > 0 && (
                    <>
                      <h3 className="sec">會遲到（{lateList.length} 人）</h3>
                      <Names list={lateList} />
                    </>
                  )}
                </>
              );
            })()}
          </>
        )
      ) : (
        <>
          {me && (
            <>
              <h3 className="sec">你會出席嗎？</h3>
              {/* 我自己的回覆用首頁就載好的 myAttendance：換場時按鈕馬上是對的，不用等這一場的名單 */}
              <RsvpButtons eventId={event.id} playerId={me.id} current={myAttendance.get(event.id)?.rsvp} disabled={rain} />
            </>
          )}

          <div className="sec-row">
            <h3 className="sec">出席名單</h3>
            {admin && <button className="btn small ghost" onClick={() => setLineupOpen(true)}>全螢幕名單</button>}
          </div>
          {loading ? waiting : (
            <>
              {event.type !== 'party' && (
                <div className="cover">
                  {/* 壘球不看投手、捕手 */}
                  {BATTERY_CHECK_TYPES.includes(event.type) && (
                    <>
                      <span className={cv.pitcher ? '' : 'lack'}>投手 {cv.pitcher} 人{cv.pitcher ? '' : '，還缺'}</span>
                      <span className={cv.catcher ? '' : 'lack'}>捕手 {cv.catcher} 人{cv.catcher ? '' : '，還缺'}</span>
                    </>
                  )}
                  {/* 開賽人數只算「會到」：會遲到的人還沒到場，不能算進去，另外標在後面。壘球要 10 人，其他 9 人 */}
                  <span className={c.yes >= need ? '' : 'lack'}>會到 {c.yes} 人{c.yes >= need ? '' : `，還差 ${need - c.yes} 人才夠開賽`}{c.late ? `（另有 ${c.late} 人會遲到）` : ''}</span>
                </div>
              )}
              {Object.keys(RSVP_LABEL).map((k) => {
                const list = players.filter((p) => byPlayer.get(p.id)?.rsvp === k);
                return (
                  <div key={k}>
                    <div className="grp">{RSVP_LABEL[k]}（{list.length}）</div>
                    <Names list={list} />
                  </div>
                );
              })}
              {(() => {
                // 沒回覆，或舊資料裡殘留已移除的選項（例如「未定」），都算尚未回覆；教練不用回覆，沒回覆就不列
                const list = players.filter((p) => mustRespond(p) && !RSVP_LABEL[byPlayer.get(p.id)?.rsvp]);
                return (
                  <>
                    <div className="grp">尚未回覆（{list.length}）</div>
                    <Names list={list} />
                  </>
                );
              })()}
            </>
          )}
        </>
      )}
      {lineupOpen && <LineupSheet event={event} players={players} attendance={attendance} onClose={() => setLineupOpen(false)} />}
    </div>
  );
}
