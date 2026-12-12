
/** 한 주의 칸 수. 일요일부터 토요일까지 — 국내 달력의 관례다. */
export const DAYS_IN_WEEK = 7;

const pad = (value: number): string => String(value).padStart(2, '0');

export const toIsoDate = (year: number, month: number, day: number): string =>
  `${String(year)}-${pad(month)}-${pad(day)}`;

export const daysInMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const firstWeekday = (year: number, month: number): number =>
  new Date(Date.UTC(year, month - 1, 1)).getUTCDay();

export interface YearMonth {
  year: number;
  month: number;
}

export const shiftMonth = ({ year, month }: YearMonth, delta: number): YearMonth => {
  const zeroBased = month - 1 + delta;

  return {
    year: year + Math.floor(zeroBased / 12),
    month: (((zeroBased % 12) + 12) % 12) + 1,
  };
};

export const monthRange = ({ year, month }: YearMonth): { from: string; to: string } => ({
  from: toIsoDate(year, month, 1),
  to: toIsoDate(year, month, daysInMonth(year, month)),
});

export interface MonthCell {
  date: string | null;
}

export interface MonthWeek {
  key: string;
  cells: MonthCell[];
}

export const buildMonthWeeks = (yearMonth: YearMonth): MonthWeek[] => {
  const { year, month } = yearMonth;
  const lead = firstWeekday(year, month);
  const total = daysInMonth(year, month);
  const weeks: MonthWeek[] = [];

  for (let start = 0; start - lead < total; start += DAYS_IN_WEEK) {
    const cells: MonthCell[] = [];

    for (let offset = 0; offset < DAYS_IN_WEEK; offset += 1) {
      const day = start + offset - lead + 1;

      cells.push({ date: day >= 1 && day <= total ? toIsoDate(year, month, day) : null });
    }

    weeks.push({ key: `${toIsoDate(year, month, 1)}-w${String(start / DAYS_IN_WEEK)}`, cells });
  }

  return weeks;
};

export const dayOfMonth = (isoDate: string): number => Number(isoDate.slice(8, 10));
