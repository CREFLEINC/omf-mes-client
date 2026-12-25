import { describe, expect, it } from 'vitest';

import { lastMonth, readRejectionFilters, toInstantRange, toRejectionQuery } from './filters';

describe('불합격 처리 이력 조회 조건', () => {
  it('기간이 없으면 현장 날짜로 최근 1개월이고, 짧은 달은 말일로 맞춘다', () => {
    expect(lastMonth(new Date('2026-12-24T18:00:00Z'))).toEqual({
      from: '2026-11-25',
      to: '2026-12-25',
    });
    expect(lastMonth(new Date('2026-03-31T03:00:00Z')).from).toBe('2026-02-28');
  });

  it('종료일은 그날을 포함하도록 다음 날 0시 미만으로 보낸다', () => {
    expect(toInstantRange({ from: '2026-12-01', to: '2026-12-31' })).toEqual({
      from: '2026-12-01T00:00:00+07:00',
      before: '2027-01-01T00:00:00+07:00',
    });
  });

  it('모르는 코드와 뒤집힌 기간은 버리고, 고른 조건만 보낸다', () => {
    const params = new URLSearchParams('from=2026-12-31&to=2026-12-01&st=X&og=TRANSFER&sp=abc');
    const filters = readRejectionFilters(params, new Date('2026-12-25T03:00:00Z'));
    expect(toRejectionQuery(filters, 7, 2, 50)).toEqual({
      openedFrom: '2026-11-25T00:00:00+07:00',
      openedTo: '2026-12-26T00:00:00+07:00',
      plantId: 7,
      originCode: 'TRANSFER',
      page: 2,
      size: 50,
    });
  });
});
