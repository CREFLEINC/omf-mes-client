import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { endAvailability, validateEndDate } from './end-policy';
import { makeRatio } from './fixtures';

const t = messages.shotConversion.end;

describe('끝낼 수 있는가', () => {
  it('끝이 없는 정책은 끝낼 수 있다', () => {
    expect(endAvailability(makeRatio(1, 1))).toEqual({ can: true, reason: null });
  });

  it('이미 끝난 정책은 사유와 함께 잠긴다', () => {
    const availability = endAvailability(makeRatio(1, 1, { effectiveTo: '2026-12-31' }));

    expect(availability.can).toBe(false);
    expect(availability.reason).toBe(t.alreadyEnded);
  });

  it('앞으로 끝날 예정인 정책도 이미 정해진 것으로 본다', () => {
    expect(endAvailability(makeRatio(1, 1, { effectiveTo: '2099-12-31' })).can).toBe(false);
  });

  it('빈 문자열은 끝이 없는 것으로 본다', () => {
    expect(endAvailability(makeRatio(1, 1, { effectiveTo: '' })).can).toBe(true);
  });
});

describe('고른 종료일', () => {
  const policy = makeRatio(1, 1, { effectiveFrom: '2026-03-01' });

  it('고르지 않았으면 고르라고 한다', () => {
    expect(validateEndDate(policy, '')).toBe(t.dateRequired);
  });

  it('시작일보다 뒤면 통과한다', () => {
    expect(validateEndDate(policy, '2026-12-31')).toBeNull();
  });

  it('시작일과 같은 날은 통과한다', () => {
    expect(validateEndDate(policy, '2026-03-01')).toBeNull();
  });

  it('시작일보다 앞이면 그 시작일을 문구에 담아 짚는다', () => {
    expect(validateEndDate(policy, '2026-01-01')).toBe(t.dateBeforeStart('2026-03-01'));
  });
});
