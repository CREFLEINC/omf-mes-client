import { describe, expect, it } from 'vitest';

import { EMERGENCY_WORK_ORDER_TYPE_CODE, isEmergencyTypeCodeKnown } from './work-order-type';

describe('긴급 W/O 유형 코드', () => {
  it('⛔ 계약이 정한 값이다 — 다른 값이면 양산 W/O 가 조용히 만들어진다', () => {
    expect(EMERGENCY_WORK_ORDER_TYPE_CODE).toBe('EMERGENCY');
  });

  it('빈 값은 모르는 것으로 본다 — 공백만 있어도 마찬가지다', () => {
    expect(isEmergencyTypeCodeKnown('')).toBe(false);
    expect(isEmergencyTypeCodeKnown('   ')).toBe(false);
  });

  it('기본값은 상수를 읽는다 — 이제 아는 값이라 열린다', () => {
    expect(isEmergencyTypeCodeKnown()).toBe(true);
  });

  it('값이 있으면 아는 것으로 본다', () => {
    expect(isEmergencyTypeCodeKnown('SYN_EMERGENCY')).toBe(true);
  });
});
