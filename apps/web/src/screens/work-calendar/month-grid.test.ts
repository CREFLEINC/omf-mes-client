import { describe, expect, it } from 'vitest';

import {
  DAYS_IN_WEEK,
  buildMonthWeeks,
  dayOfMonth,
  daysInMonth,
  monthRange,
  shiftMonth,
  toIsoDate,
} from './month-grid';

describe('toIsoDate', () => {
  it('자릿수를 맞춰 만든다', () => {
    expect(toIsoDate(2026, 1, 5)).toBe('2026-01-05');
    expect(toIsoDate(2026, 12, 31)).toBe('2026-12-31');
  });
});

describe('daysInMonth', () => {
  it.each([
    [2026, 1, 31],
    [2026, 2, 28],
    [2026, 4, 30],
    [2026, 12, 31],
  ])('%s년 %s월은 %s일이다', (year, month, expected) => {
    expect(daysInMonth(year, month)).toBe(expected);
  });

  it.each([
    [2024, 29],
    [2000, 29],
    [1900, 28],
    [2100, 28],
  ])('%s년 2월은 %s일이다', (year, expected) => {
    expect(daysInMonth(year, 2)).toBe(expected);
  });
});

describe('shiftMonth', () => {
  it('같은 해 안에서 옮긴다', () => {
    expect(shiftMonth({ year: 2026, month: 5 }, 1)).toEqual({ year: 2026, month: 6 });
    expect(shiftMonth({ year: 2026, month: 5 }, -1)).toEqual({ year: 2026, month: 4 });
  });

  it('연말·연초를 넘는다', () => {
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 });
  });

  it('여러 달을 한 번에 옮긴다', () => {
    expect(shiftMonth({ year: 2026, month: 3 }, -5)).toEqual({ year: 2025, month: 10 });
    expect(shiftMonth({ year: 2026, month: 3 }, 24)).toEqual({ year: 2028, month: 3 });
  });

  it('0 은 그 달 그대로다', () => {
    expect(shiftMonth({ year: 2026, month: 7 }, 0)).toEqual({ year: 2026, month: 7 });
  });
});

describe('monthRange', () => {
  /* ⛔ 계약이 기간을 반드시 요구한다 — 한 해가 365행이라 전량을 내리지 않는다. */
  it('그 달의 처음과 끝을 준다', () => {
    expect(monthRange({ year: 2026, month: 2 })).toEqual({ from: '2026-02-01', to: '2026-02-28' });
    expect(monthRange({ year: 2024, month: 2 })).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  });

  it('이웃 달로 넓히지 않는다', () => {
    const range = monthRange({ year: 2026, month: 8 });

    expect(range.from.startsWith('2026-08')).toBe(true);
    expect(range.to.startsWith('2026-08')).toBe(true);
  });
});

describe('buildMonthWeeks', () => {
  const august = buildMonthWeeks({ year: 2026, month: 8 });

  it('모든 주가 일곱 칸이다', () => {
    for (const week of august) {
      expect(week.cells).toHaveLength(DAYS_IN_WEEK);
    }
  });

  it('그 달의 모든 날이 정확히 한 번씩 있다', () => {
    const dates = august.flatMap((week) => week.cells.map((cell) => cell.date)).filter(Boolean);

    expect(dates).toHaveLength(31);
    expect(new Set(dates).size).toBe(31);
    expect(dates[0]).toBe('2026-08-01');
    expect(dates.at(-1)).toBe('2026-08-31');
  });

  /* ⭐ 1일이 그 요일 자리에 서야 달력이다 — 2026-08-01 은 토요일이라 첫 주의 마지막 칸이다. */
  it('1일이 제 요일 자리에 선다', () => {
    expect(august[0]?.cells.map((cell) => cell.date)).toEqual([
      null,
      null,
      null,
      null,
      null,
      null,
      '2026-08-01',
    ]);
  });

  it('빈칸은 `null` 이지 이웃 달의 날짜가 아니다', () => {
    const blanks = august.flatMap((week) => week.cells).filter((cell) => cell.date === null);

    expect(blanks.length).toBeGreaterThan(0);
    for (const cell of blanks) {
      expect(cell.date).toBeNull();
    }
  });

  it('1일이 일요일이면 앞 빈칸이 없다', () => {
    expect(buildMonthWeeks({ year: 2026, month: 2 })[0]?.cells[0]?.date).toBe('2026-02-01');
  });

  it('주 키가 서로 다르다', () => {
    const keys = august.map((week) => week.key);

    expect(new Set(keys).size).toBe(keys.length);
  });

  it('필요한 주만 만든다', () => {
    expect(buildMonthWeeks({ year: 2026, month: 2 })).toHaveLength(4);
    expect(august.length).toBeGreaterThan(4);
  });
});

describe('dayOfMonth', () => {
  it('날짜 숫자를 읽는다', () => {
    expect(dayOfMonth('2026-08-01')).toBe(1);
    expect(dayOfMonth('2026-08-31')).toBe(31);
  });
});
