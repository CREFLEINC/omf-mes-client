import { describe, expect, it } from 'vitest';

import {
  MAX_PERIOD_DAYS,
  addDays,
  calendarMonth,
  calendarWeek,
  isInPeriod,
  periodDays,
  periodProblemOf,
  periodRange,
  stepPeriod,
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

describe('주간 · 월간 단위', () => {
  it('주간은 월요일부터 일요일까지고 일요일도 그 주에 든다', () => {
    const week = { unit: 'week', from: '2026-12-21', to: '2026-12-27' };

    expect(calendarWeek('2026-12-21')).toEqual(week);
    expect(calendarWeek('2026-12-27')).toEqual(week);
  });

  it('월간은 1일부터 말일까지다', () => {
    expect(calendarMonth('2028-02-10')).toEqual({
      unit: 'month',
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(calendarMonth('2026-12-31').to).toBe('2026-12-31');
  });

  it('이전 · 다음은 단위대로 해를 넘어 옮긴다', () => {
    expect(stepPeriod(calendarMonth('2026-12-25'), 1)).toEqual(calendarMonth('2027-01-01'));
    expect(stepPeriod(calendarMonth('2026-03-31'), -1)).toEqual(calendarMonth('2026-02-01'));
    expect(stepPeriod(calendarWeek('2026-12-30'), 1)).toEqual(calendarWeek('2027-01-04'));
  });

  it('시각은 공장 날짜로 바꿔 견주고 날짜가 없으면 기간에서 뺀다', () => {
    const day = { from: '2026-12-25', to: '2026-12-25' };

    expect(isInPeriod('2026-12-24T17:00:00Z', day)).toBe(true);
    expect(isInPeriod('2026-12-25T17:00:00Z', day)).toBe(false);
    expect(isInPeriod('2026-12-25', day)).toBe(true);
    expect(isInPeriod(null, day)).toBe(false);
    expect(isInPeriod(null, null)).toBe(true);
  });
});
