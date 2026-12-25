import { describe, expect, it } from 'vitest';

import { remainingDecisionQty, skipsHoldRelease } from './types';

describe('재등록 대상 판정', () => {
  it('특채와 재작업은 보류를 고르지 않고 정상은 고른다', () => {
    expect(skipsHoldRelease({ dispositionTypeCode: 'CONCESSION' })).toBe(true);
    expect(skipsHoldRelease({ dispositionTypeCode: 'REWORK' })).toBe(true);
    expect(skipsHoldRelease({ dispositionTypeCode: 'NORMAL' })).toBe(false);
  });

  it('재등록 한도는 서버가 준 재등록 잔량이고, 없으면 판정 수량에서 처리한 수량을 뺀다', () => {
    expect(
      remainingDecisionQty({ decisionQty: 100, followUpQty: 0, reinstateRemainingQty: 40 }),
    ).toBe(40);
    expect(
      remainingDecisionQty({ decisionQty: 100, followUpQty: 30, reinstateRemainingQty: null }),
    ).toBe(70);
  });
});
