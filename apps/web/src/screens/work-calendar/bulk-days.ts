import { DAYS_IN_WEEK, toIsoDate } from './month-grid';

const toUtcTime = (isoDate: string): number | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);

  if (match === null) return null;

  const [, year, month, day] = match;
  const time = Date.UTC(Number(year), Number(month) - 1, Number(day));
  const back = new Date(time);

  return back.getUTCMonth() === Number(month) - 1 && back.getUTCDate() === Number(day)
    ? time
    : null;
};

const DAY_MS = 86_400_000;

export const weekdayOf = (isoDate: string): number | null => {
  const time = toUtcTime(isoDate);

  return time === null ? null : new Date(time).getUTCDay();
};

export const expandDates = (from: string, to: string, weekdays: readonly number[]): string[] => {
  const start = toUtcTime(from);
  const end = toUtcTime(to);

  if (start === null || end === null) return [];

  const wanted = weekdays.length === 0 ? null : new Set(weekdays);
  const dates: string[] = [];

  for (let time = start; time <= end; time += DAY_MS) {
    const at = new Date(time);

    if (wanted !== null && !wanted.has(at.getUTCDay())) continue;

    dates.push(toIsoDate(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate()));
  }

  return dates;
};

export const WEEKDAY_NUMBERS: readonly number[] = Array.from(
  { length: DAYS_IN_WEEK },
  (_unused, index) => index,
);
