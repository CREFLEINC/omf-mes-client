import { describe, expect, it } from 'vitest';

import {
  MAX_PERIOD_DAYS,
  addDays,
  periodDays,
  periodProblemOf,
  periodRange,
  todayPeriod,
  weekPeriod,
} from './period';

describe('작업 이력 기간', () => {
  it('최근 7일은 오늘을 포함한 7일이다', () => {
    const week = weekPeriod('2026-12-09');

    expect(week).toEqual({ from: '2026-12-03', to: '2026-12-09' });
    expect(periodDays(week)).toBe(7);
    expect(periodDays(todayPeriod('2026-12-09'))).toBe(1);
  });

  it('달 · 해를 넘겨 날짜를 센다', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('종료일 하루를 다 담게 끝을 다음 날 0시로 보낸다', () => {
    expect(periodRange({ from: '2026-12-03', to: '2026-12-09' })).toEqual({
      from: '2026-12-03T00:00:00+07:00',
      to: '2026-12-10T00:00:00+07:00',
    });
  });

  it('거꾸로 된 기간 · 3개월을 넘는 기간 · 덜 고른 기간을 막는다', () => {
    expect(periodProblemOf({ from: '2026-12-09', to: '2026-12-03' })).toBe('order');
    expect(periodProblemOf({ from: '2026-12-03', to: '' })).toBe('incomplete');
    expect(
      periodProblemOf({ from: '2026-09-01', to: addDays('2026-09-01', MAX_PERIOD_DAYS) }),
    ).toBe('tooLong');
    expect(
      periodProblemOf({ from: '2026-09-01', to: addDays('2026-09-01', MAX_PERIOD_DAYS - 1) }),
    ).toBeNull();
  });
});
