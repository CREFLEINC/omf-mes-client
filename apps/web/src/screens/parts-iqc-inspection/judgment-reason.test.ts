import { describe, expect, it } from 'vitest';

import { splitJudgmentReason, withJudgmentReason } from './judgment-reason';

describe('판정 변경 사유와 비고', () => {
  it('사유를 비고 맨 앞 줄에 붙이고 다시 나눈다', () => {
    const saved = withJudgmentReason(' 재측정\n확인 ', '현장 비고\n둘째 줄');

    expect(saved).toBe('[판정 변경 사유] 재측정 확인\n현장 비고\n둘째 줄');
    expect(splitJudgmentReason(saved)).toEqual({
      reason: '재측정 확인',
      remarks: '현장 비고\n둘째 줄',
    });
  });

  it('사유가 없으면 비고를 그대로 둔다', () => {
    expect(withJudgmentReason(' ', '현장 비고')).toBe('현장 비고');
    expect(splitJudgmentReason('현장 비고')).toEqual({ reason: '', remarks: '현장 비고' });
    expect(splitJudgmentReason(undefined)).toEqual({ reason: '', remarks: '' });
  });
});
