import { messages } from '@omf-mes/i18n';

const t = messages.workOrderProgress.filters;

export const DEFAULT_PERIOD_REACH_DAYS = 14;

export const WIDE_PERIOD_DAYS = 92;

export interface PeriodInput {
  from: string;
  to: string;
}

export interface PeriodBounds {
  from: string;
  to: string;
}

export type PeriodState =
  | { kind: 'ready'; bounds: PeriodBounds; warning: string | null }
  | { kind: 'blocked'; reason: string };

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

const parseCalendarDate = (value: string): CalendarDate | null => {
  const match = DATE_PATTERN.exec(value);
  if (match === null) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? { year, month, day }
    : null;
};

export const isPeriodDate = (value: string): boolean => parseCalendarDate(value) !== null;

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

const formatDate = (date: Date): string =>
  `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;

export const defaultPeriod = (today: Date): PeriodInput => {
  const dayAt = (offset: number): string =>
    formatDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset));

  return { from: dayAt(-DEFAULT_PERIOD_REACH_DAYS), to: dayAt(DEFAULT_PERIOD_REACH_DAYS) };
};

const zoneOf = (offsetMinutes: number): string => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

const nextDay = (date: CalendarDate): string =>
  formatDate(new Date(date.year, date.month - 1, date.day + 1));

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const spanInDays = (from: CalendarDate, to: CalendarDate): number => {
  const start = Date.UTC(from.year, from.month - 1, from.day);
  const end = Date.UTC(to.year, to.month - 1, to.day);

  return Math.round((end - start) / MS_PER_DAY) + 1;
};

export const resolvePeriod = (input: PeriodInput, offsetMinutes: number): PeriodState => {
  if (input.from === '' || input.to === '') {
    return { kind: 'blocked', reason: t.periodRequired };
  }

  const from = parseCalendarDate(input.from);
  const to = parseCalendarDate(input.to);

  if (from === null || to === null) {
    return { kind: 'blocked', reason: t.periodInvalid };
  }

  if (input.to < input.from) {
    return { kind: 'blocked', reason: t.periodReversed };
  }

  const zone = zoneOf(offsetMinutes);

  return {
    kind: 'ready',
    bounds: {
      from: `${input.from}T00:00:00${zone}`,
      to: `${nextDay(to)}T00:00:00${zone}`,
    },
    warning: spanInDays(from, to) > WIDE_PERIOD_DAYS ? t.periodWide : null,
  };
};

export const periodDays = (input: PeriodInput): string[] => {
  const from = parseCalendarDate(input.from);
  const to = parseCalendarDate(input.to);
  if (from === null || to === null || input.to < input.from) return [];

  return Array.from({ length: spanInDays(from, to) }, (_unused, index) =>
    formatDate(new Date(from.year, from.month - 1, from.day + index)),
  );
};

export const periodLockReason = (input: PeriodInput): string | null => {
  const state = resolvePeriod(input, 0);
  return state.kind === 'blocked' ? state.reason : null;
};
