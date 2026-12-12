import { messages } from '@omf-mes/i18n';

const t = messages.integrationSync;

export const DEFAULT_PERIOD_DAYS = 7;

export interface PeriodInput {
  from: string;
  to: string;
}

export interface PeriodQuery {
  createdFrom: string;
  createdTo: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isDate = (value: string): boolean => DATE_PATTERN.test(value);

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

export const validatePeriod = (
  input: PeriodInput,
  reasons: { searchNeedsPeriod: string; periodReversed: string } = t.reasons,
): string | null => {
  if (!isDate(input.from) || !isDate(input.to)) return reasons.searchNeedsPeriod;

  if (input.to < input.from) return reasons.periodReversed;

  return null;
};

export const toPeriodQuery = (input: PeriodInput, offsetMinutes: number): PeriodQuery => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const zone = `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;

  return {
    createdFrom: `${input.from}T00:00:00${zone}`,
    createdTo: `${input.to}T23:59:59${zone}`,
  };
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
