import { describe, expect, it } from 'vitest';
import { isReleasedWorkOrder } from './release-result';

describe('isReleasedWorkOrder', () => {
  it.each(['RELEASED', 'IN_PROGRESS', 'SUSPENDED', 'COMPLETED', 'CLOSED'])(
    '%s 는 배포한 작업지시다',
    (statusCode) => {
      expect(isReleasedWorkOrder({ statusCode })).toBe(true);
    },
  );

  it.each(['PLANNED', 'CONFIRMED'])('%s 는 배포 전이다', (statusCode) => {
    expect(isReleasedWorkOrder({ statusCode })).toBe(false);
  });

  it('배포한 뒤 취소한 작업지시는 배포한 것으로 세지 않는다', () => {
    expect(
      isReleasedWorkOrder({ statusCode: 'CANCELLED', releasedAt: '2026-12-28T01:00:00Z' }),
    ).toBe(false);
  });
});
