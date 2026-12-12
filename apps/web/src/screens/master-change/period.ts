import { messages } from '@omf-mes/i18n';

const t = messages.masterChange;

export const DEFAULT_PERIOD_DAYS = 7;

export interface PeriodInput {
  from: string;
  to: string;
}

export interface PeriodQuery {
  occurredFrom: string;
  occurredTo: string;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const isDate = (value: string): boolean => {
  const matched = DATE_PATTERN.exec(value);
  if (matched === null) return false;

  const year = Number(matched[1]);
  const month = Number(matched[2]);
  const day = Number(matched[3]);
  const made = new Date(year, month - 1, day);

  return made.getFullYear() === year && made.getMonth() === month - 1 && made.getDate() === day;
};

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

export const validatePeriod = (input: PeriodInput): string | null => {
  if (!isDate(input.from) || !isDate(input.to)) return t.reasons.searchNeedsPeriod;

  if (input.to < input.from) return t.reasons.periodReversed;

  return null;
};

export const toPeriodQuery = (input: PeriodInput, offsetMinutes: number): PeriodQuery => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  const zone = `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;

  return {
    occurredFrom: `${input.from}T00:00:00${zone}`,
    occurredTo: `${input.to}T23:59:59${zone}`,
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
