import { messages } from '@omf-mes/i18n';

const t = messages.dispatchHistory.errors;

export const DEFAULT_PERIOD_DAYS = 7;
export const MAX_PERIOD_DAYS = 31;

export interface PeriodInput {
  from: string;
  to: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;
const pad = (value: number, length: number): string => String(value).padStart(length, '0');

const daysInclusive = (input: PeriodInput): number =>
  (Date.parse(`${input.to}T00:00:00Z`) - Date.parse(`${input.from}T00:00:00Z`)) / DAY_MS + 1;

export const validatePeriod = (input: PeriodInput): string | null => {
  if (!DATE_PATTERN.test(input.from) || !DATE_PATTERN.test(input.to)) return t.periodRequired;
  if (input.to < input.from) return t.periodReversed;
  return daysInclusive(input) > MAX_PERIOD_DAYS ? t.periodTooLong : null;
};

export const toPeriodQuery = (
  input: PeriodInput,
  offsetMinutes: number,
): { from: string; to: string } => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const zone = `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
  const next = new Date(Date.parse(`${input.to}T00:00:00Z`) + DAY_MS);
  const nextDay = `${pad(next.getUTCFullYear(), 4)}-${pad(next.getUTCMonth() + 1, 2)}-${pad(next.getUTCDate(), 2)}`;
  return { from: `${input.from}T00:00:00${zone}`, to: `${nextDay}T00:00:00${zone}` };
};

export const defaultPeriod = (today: Date): PeriodInput => {
  const format = (date: Date): string =>
    `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;
  const from = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - (DEFAULT_PERIOD_DAYS - 1),
  );
  return { from: format(from), to: format(today) };
};
