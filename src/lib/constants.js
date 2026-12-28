// 集合名稱與狀態值集中在這裡，避免各處打錯字
export const COL = {
  players: 'players',
  playerPhotos: 'playerPhotos',
  events: 'events',
  attendance: 'attendance',
  bags: 'bags',
  bagPhotos: 'bagPhotos',
  handoffs: 'handoffs',
  draws: 'draws',
  prizePhotos: 'prizePhotos',
  drafts: 'drafts',
  lineBindings: 'lineBindings',
};

// 分隊選秀的狀態：setup＝還在設定（隊長、選秀名單），大家看不到入口；live＝選秀進行中；done＝選完了，分隊名單生效
export const DRAFT_STATUS = { setup: 'setup', live: 'live', done: 'done' };

// 新增選秀時兩隊的預設隊名（不用顏色分隊，隊名可以自己改）
export const DEFAULT_TEAMS = [
  { id: 't1', name: 'A隊', captainId: '' },
  { id: 't2', name: 'B隊', captainId: '' },
];
export const CAPTAIN_ROLE = '副隊長'; // 新增選秀時，預設由副隊長當兩隊的隊長

// 尾牙抽獎的舞台階段：idle＝還沒抽（等主持人選獎項、按開抽）、spinning＝抽獎中（大家的手機各自播名字跳動的動畫）、
// revealed＝已揭曉（得主寫在文件裡）。每一輪只寫兩次：開抽、揭曉，不靠時間戳記對齊，所以不受各手機時鐘誤差影響
export const DRAW_PHASE = { idle: 'idle', spinning: 'spinning', revealed: 'revealed' };

// 出席回覆有「會到」「會遲到」「不會到」，不做「未定」；還沒回覆的人另外算「尚未回覆」。
// 物件的 key 順序就是按鈕與名單分組的順序
export const RSVP = { yes: 'yes', late: 'late', no: 'no' };
export const RSVP_LABEL = { yes: '會到', late: '會遲到', no: '不會到' };
// 出席統計的權重：會到算 1 次、會遲到算 0.5 次，其他不算
export const ATTEND_WEIGHT = { yes: 1, late: 0.5 };
export const ATTEND_RSVPS = Object.keys(ATTEND_WEIGHT);

// 比賽依用球分三種：硬式棒球、軟式棒球（rubberball）、壘球
export const EVENT_TYPE = {
  practice: 'practice', hardball: 'hardball', rubberball: 'rubberball', softball: 'softball', party: 'party',
};
export const EVENT_TYPE_LABEL = {
  practice: '練球', hardball: '硬式比賽', rubberball: '軟式比賽', softball: '壘球比賽', party: '聚會',
};

// 比賽（有對手、要集合暖身的活動）；練球與聚會不是
export const GAME_TYPES = ['hardball', 'rubberball', 'softball'];
// 比賽要提前多久集合（分鐘）。只有「當天那個場地的第一場」要提醒，見 lib/gather.js
export const GATHER_MINUTES = 60;

// 球具袋的「必帶場合」：哪幾種活動要帶這個袋子（聚會不用）。順序就是表單勾選鈕與顯示的順序
export const BAG_EVENT_TYPES = ['practice', 'hardball', 'rubberball', 'softball'];
export const BAG_TYPE_LABEL = { practice: '練球', hardball: '硬式', rubberball: '軟式', softball: '壘球' };

export const JERSEYS =['條紋衣', '練習衣', '隨意穿'];
export const DEFAULT_JERSEY = '練習衣'; // 新增活動時的預設（不要用 JERSEYS[0]，選單順序跟預設是兩回事）

// 管理職：有任何一個就有管理權限（players.isAdmin），各職務的權限完全相同，差別只在標示身分。
// 每個職務可以有多人，一人一個職務。「卸任管理」是已經卸任、但仍保有管理權限的人
export const COACH_ROLE = '教練'; // 教練不用回覆出席，見 lib/stats.js 的 mustRespond
export const ADMIN_ROLES = ['隊長', '副隊長', '總務', COACH_ROLE, '卸任管理'];

export const EVENT_STATUS = { on: 'on', rain: 'rain' };

export const POSITIONS = ['投手', '捕手', '一壘手', '內野手', '外野手'];
export const INFIELD = ['一壘手', '內野手'];
export const BATS_THROWS = ['右投右打', '右投左打', '左投左打', '左投右打', '右投兩打', '左投兩打'];
export const EXPERIENCE = ['完全新手', '重新開始', '國小打過', '高中棒球隊', '更高層級', '棒球多年', '壘球多年'];

export const TEAM_NAME = 'CobrasOB';

// 開賽至少要幾人：預設 9 人，壘球 10 人。活動視窗的「還差 N 人才夠開賽」用 minPlayers(event.type)
export const MIN_PLAYERS = 9;
export const MIN_PLAYERS_BY_TYPE = { softball: 10 };
export const minPlayers = (type) => MIN_PLAYERS_BY_TYPE[type] ?? MIN_PLAYERS;

// 要提醒「還缺投手、捕手」的活動類型：壘球不看這個，聚會更不用
export const BATTERY_CHECK_TYPES = ['practice', 'hardball', 'rubberball'];
