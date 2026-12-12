import { describe, expect, it } from 'vitest';

import { toJudgmentDirection } from './judgment-direction';

describe('toJudgmentDirection', () => {
  it('계약이 적어 둔 3값의 방향을 서로 다르게 낸다', () => {
    expect(toJudgmentDirection('ACCEPTED')).toBe('release');
    expect(toJudgmentDirection('REJECTED')).toBe('hold');
    expect(toJudgmentDirection('HELD')).toBe('pending');
  });

  it('모르는 코드에 방향을 지어내지 않는다', () => {
    expect(toJudgmentDirection('SOMETHING_NEW')).toBe('unknown');
    expect(toJudgmentDirection('')).toBe('unknown');
  });
});
