import { describe, expect, it } from 'vitest';

import { RESULT_STATUS } from './queries';

describe('검사 결과 상태값은 계약의 영문 코드다 — #1004', () => {
  it('임시 저장은 DRAFT 다', () => {
    expect(RESULT_STATUS.draft).toBe('DRAFT');
  });

  it('검사 확정은 CONFIRMED 다', () => {
    expect(RESULT_STATUS.confirmed).toBe('CONFIRMED');
  });

  it('한국어 표시명을 코드 자리에 두지 않는다', () => {
    const hasHangul = (value: string): boolean => /[가-힣]/u.test(value);

    expect(hasHangul(RESULT_STATUS.draft)).toBe(false);
    expect(hasHangul(RESULT_STATUS.confirmed)).toBe(false);
  });
});
