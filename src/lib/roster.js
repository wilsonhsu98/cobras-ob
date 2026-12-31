// 依守備位置篩選球員（點將錄、選秀頁共用）。一壘只看一壘手、內野只看內野手，兩個互不包含；兼任的人（例如「內野手、一壘手」）兩邊都找得到
export const POSITION_FILTERS = {
  全部: () => true,
  投手: (p) => p.positions?.includes('投手'),
  捕手: (p) => p.positions?.includes('捕手'),
  一壘: (p) => p.positions?.includes('一壘手'),
  內野: (p) => p.positions?.includes('內野手'),
  外野: (p) => p.positions?.includes('外野手'),
};
