import { messages } from '@omf-mes/i18n';

const t = messages.inboundSchedule;

export interface PeriodInput {
  from: string;
  to: string;
}

export interface PeriodQuery {
  expectedReceiptDateFrom?: string;
  expectedReceiptDateTo?: string;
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

export const DEFAULT_PERIOD_DAYS = 28;

export const addDays = (date: string, days: number): string => {
  const [year, month, day] = date.split('-').map(Number);
  const made = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) + days));

  return made.toISOString().slice(0, 10);
};

export const defaultPeriod = (today: string): PeriodInput => ({
  from: addDays(today, -DEFAULT_PERIOD_DAYS),
  to: addDays(today, DEFAULT_PERIOD_DAYS),
});

export const readPeriod = (params: URLSearchParams, fallback: PeriodInput): PeriodInput => ({
  from: params.get('from') ?? fallback.from,
  to: params.get('to') ?? fallback.to,
});

export { formatDotDate as formatDate } from '../../patterns/po-board';

export const validatePeriod = (input: PeriodInput): string | null => {
  const hasFrom = input.from !== '';
  const hasTo = input.to !== '';

  if (hasFrom && !isDate(input.from)) return t.reasons.periodInvalid;
  if (hasTo && !isDate(input.to)) return t.reasons.periodInvalid;

  if (hasFrom && hasTo && input.to < input.from) return t.reasons.periodReversed;

  return null;
};

export const toPeriodQuery = (input: PeriodInput): PeriodQuery => ({
  ...(input.from === '' ? {} : { expectedReceiptDateFrom: input.from }),
  ...(input.to === '' ? {} : { expectedReceiptDateTo: input.to }),
});
