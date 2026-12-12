import { messages } from '@omf-mes/i18n';

const t = messages.downtimeSummary;

export const DEFAULT_PERIOD_DAYS = 30;

export interface PeriodInput {
  from: string;
  to: string;
}

export interface PeriodQuery {
  startedFrom: string;
  startedTo: string;
}

export type PeriodState =
  { kind: 'ready'; query: PeriodQuery } | { kind: 'blocked'; reason: string };

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, width: number): string => String(value).padStart(width, '0');

const formatDate = (date: Date): string =>
  `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;

export const isPeriodDate = (value: string): boolean => {
  const match = DATE_PATTERN.exec(value);
  if (match === null) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

export const defaultPeriod = (today: Date): PeriodInput => {
  const from = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate() - (DEFAULT_PERIOD_DAYS - 1),
  );

  return { from: formatDate(from), to: formatDate(today) };
};

export const resolvePeriod = (input: PeriodInput): PeriodState => {
  if (input.from === '' || input.to === '') {
    return { kind: 'blocked', reason: t.filters.periodRequired };
  }

  if (!isPeriodDate(input.from) || !isPeriodDate(input.to)) {
    return { kind: 'blocked', reason: t.filters.periodInvalid };
  }

  if (input.to < input.from) {
    return { kind: 'blocked', reason: t.filters.periodReversed };
  }

  return { kind: 'ready', query: { startedFrom: input.from, startedTo: input.to } };
};

export const periodLockReason = (input: PeriodInput): string | null => {
  const state = resolvePeriod(input);

  return state.kind === 'blocked' ? state.reason : null;
};
