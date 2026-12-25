import { describe, expect, it } from 'vitest';

import { distinctLotIds, hasShortage } from './detail-inputs-model';

describe('distinctLotIds', () => {
  it('같은 LOT을 여러 번 투입해도 한 번만 센다', () => {
    expect(distinctLotIds([{ lotId: 801 }, { lotId: 802 }, { lotId: 801 }])).toEqual([801, 802]);
  });
});

describe('hasShortage', () => {
  it('지금 기준 부족 수량을 먼저 보고 없으면 요청 때 부족 수량을 본다', () => {
    expect(hasShortage([{ dynamicShortageQtyTotal: 0, shortageQtyTotal: 5 }])).toBe(false);
    expect(hasShortage([{ shortageQtyTotal: 5 }])).toBe(true);
    expect(hasShortage([{ shortageQtyTotal: 0 }, {}])).toBe(false);
  });
});
