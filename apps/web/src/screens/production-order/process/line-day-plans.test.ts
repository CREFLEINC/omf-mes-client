import { describe, expect, it } from 'vitest';

import { inLineOrder, sameSlot } from './line-day-plans';

describe('한 교대 안의 생산 순서', () => {
  it('순서 번호가 없는 저장 계획, 번호 순, 저장하지 않은 계획 차례다', () => {
    const plans = [
      { planId: null, sequenceNo: null },
      { planId: 5, sequenceNo: 3 },
      { planId: 9, sequenceNo: null },
      { planId: 7, sequenceNo: 1 },
      { planId: 4, sequenceNo: null },
    ];
    expect([...plans].sort(inLineOrder).map((plan) => plan.planId)).toEqual([4, 9, 7, 5, null]);
  });

  it('교대가 빈 옛 계획은 그날 모든 교대와 같은 자리로 본다', () => {
    const slot = (shiftId: string, date = '2026-12-10') => ({ date, shiftId });
    expect(sameSlot(slot(''), slot('37'))).toBe(true);
    expect(sameSlot(slot('36'), slot('37'))).toBe(false);
    expect(sameSlot(slot('37'), slot('37', '2026-12-11'))).toBe(false);
  });
});
