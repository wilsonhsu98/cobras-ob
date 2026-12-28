import { INFIELD } from './constants';

// 依守備位置篩選球員（點將錄、選秀頁共用）。內野包含一壘手與內野手
export const POSITION_FILTERS = {
  全部: () => true,
  投手: (p) => p.positions?.includes('投手'),
  捕手: (p) => p.positions?.includes('捕手'),
  內野: (p) => p.positions?.some((x) => INFIELD.includes(x)),
  外野: (p) => p.positions?.includes('外野手'),
};
