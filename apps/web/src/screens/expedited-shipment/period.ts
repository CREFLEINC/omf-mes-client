
const pad = (value: number): string => String(value).padStart(2, '0');

export interface Period {
  from: string;
  to: string;
}

export const toDateString = (date: Date): string =>
  `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isDate = (value: string): boolean => {
  if (!DATE_PATTERN.test(value)) return false;

  const parts = value.split('-').map(Number);
  const [year, month, day] = parts;
  if (year === undefined || month === undefined || day === undefined) return false;

  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

export const defaultPeriod = (today: Date): Period => {
  const from = new Date(today.getFullYear(), today.getMonth() - 1, today.getDate());
  return { from: toDateString(from), to: toDateString(today) };
};

export const isUsablePeriod = (period: Period): boolean =>
  isDate(period.from) && isDate(period.to) && period.from <= period.to;
