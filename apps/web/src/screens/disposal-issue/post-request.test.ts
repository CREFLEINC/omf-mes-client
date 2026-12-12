import { describe, expect, it } from 'vitest';

import { toPostRequest } from './post-request';

const ISSUE = { issuedAt: '2026-08-08T14:20:00+09:00' };

const NOW = new Date('2026-08-11T09:30:00+09:00');

describe('toPostRequest — 전기 본문', () => {
  it('영업일과 발생 시각 둘만 싣는다', () => {
    expect(Object.keys(toPostRequest({ issue: ISSUE, now: NOW })).sort()).toEqual([
      'businessDate',
      'occurredAt',
    ]);
  });

  it('영업일이 출고 일시의 날짜이고 실행 시각의 날짜가 아니다', () => {
    const body = toPostRequest({ issue: ISSUE, now: NOW });

    expect(body.businessDate).toBe('2026-08-08');
    expect(body.businessDate).not.toBe('2026-08-11');
  });

  it('발생 시각이 제출 순간이고 offset이 붙는다', () => {
    const body = toPostRequest({ issue: ISSUE, now: NOW });

    expect(body.occurredAt).toMatch(/^2026-08-11T09:30:00[+-]\d{2}:\d{2}$/);
    expect(body.occurredAt).not.toBe(ISSUE.issuedAt);
  });

  it('자정 가까운 출고 일시에서도 그날의 날짜를 그대로 쓴다', () => {
    const body = toPostRequest({
      issue: { issuedAt: '2026-08-08T23:59:00+09:00' },
      now: NOW,
    });

    expect(body.businessDate).toBe('2026-08-08');
  });

  it('UTC 표기로 오면 그 문자열의 앞 10자를 그대로 쓴다', () => {
    const body = toPostRequest({ issue: { issuedAt: '2026-08-08T17:00:00Z' }, now: NOW });

    expect(body.businessDate).toBe('2026-08-08');
  });

  it('오프셋이 달라도 문자열의 날짜 조각을 해석 없이 쓴다', () => {
    expect(
      toPostRequest({ issue: { issuedAt: '2026-08-08T23:30:00-05:00' }, now: NOW }).businessDate,
    ).toBe('2026-08-08');
  });

  it('제출 시각이 달라져도 영업일은 바뀌지 않는다', () => {
    const first = toPostRequest({ issue: ISSUE, now: new Date('2026-08-11T09:30:00+09:00') });
    const second = toPostRequest({ issue: ISSUE, now: new Date('2026-09-01T18:05:00+09:00') });

    expect(first.businessDate).toBe(second.businessDate);
    expect(first.occurredAt).not.toBe(second.occurredAt);
  });
});
