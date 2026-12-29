import { describe, expect, it } from 'vitest';

import { distinctLotIds, hasShortage, requestShortageQty } from './detail-inputs-model';

describe('distinctLotIds', () => {
  it('같은 LOT을 여러 번 투입해도 한 번만 센다', () => {
    expect(distinctLotIds([{ lotId: 801 }, { lotId: 802 }, { lotId: 801 }])).toEqual([801, 802]);
  });
});

describe('hasShortage', () => {
  it('부족은 서버가 나눠 준 두 값의 합이다', () => {
    expect(requestShortageQty({ dynamicShortageQtyTotal: 5, shortageQtyTotal: 15 })).toBe(20);
    expect(hasShortage([{ dynamicShortageQtyTotal: 0, shortageQtyTotal: 5 }])).toBe(true);
    expect(hasShortage([{ dynamicShortageQtyTotal: 5, shortageQtyTotal: 0 }])).toBe(true);
    expect(hasShortage([{ shortageQtyTotal: 5 }])).toBe(true);
    expect(hasShortage([{ shortageQtyTotal: 0 }, {}])).toBe(false);
  });

  it('완료되거나 취소된 요청의 부족은 알리지 않는다', () => {
    expect(hasShortage([{ displayStatus: 'DONE', shortageQtyTotal: 5 }])).toBe(false);
    expect(hasShortage([{ displayStatus: 'CANCELLED', shortageQtyTotal: 5 }])).toBe(false);
    expect(hasShortage([{ displayStatus: 'IN_PROGRESS', shortageQtyTotal: 5 }])).toBe(true);
  });
});
