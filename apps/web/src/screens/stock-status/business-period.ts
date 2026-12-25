import { messages } from '@omf-mes/i18n';

const t = messages.stockStatus;

export const DEFAULT_HISTORY_MONTHS = 1;

export interface BusinessPeriod {
  from: string;
  to: string;
}

export const EMPTY_PERIOD: BusinessPeriod = { from: '', to: '' };

export interface BusinessPeriodQuery {
  businessDateFrom: string;
  businessDateTo: string;
}

export type BusinessPeriodState =
  { kind: 'ready'; query: BusinessPeriodQuery } | { kind: 'blocked'; reason: string };

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

export const toDateInput = (at: Date): string =>
  `${pad(at.getFullYear(), 4)}-${pad(at.getMonth() + 1, 2)}-${pad(at.getDate(), 2)}`;

export const isBusinessDate = (value: string): boolean => {
  const matched = DATE_PATTERN.exec(value);

  if (matched === null) return false;

  const [year, month, day] = [Number(matched[1]), Number(matched[2]), Number(matched[3])];
  const made = new Date(year, month - 1, day);

  return made.getFullYear() === year && made.getMonth() === month - 1 && made.getDate() === day;
};

export const resolveBusinessPeriod = (period: BusinessPeriod): BusinessPeriodState => {
  if (!isBusinessDate(period.from) || !isBusinessDate(period.to)) {
    return { kind: 'blocked', reason: t.reasons.historyNeedsPeriod };
  }

  if (period.to < period.from) {
    return { kind: 'blocked', reason: t.reasons.historyPeriodReversed };
  }

  return { kind: 'ready', query: { businessDateFrom: period.from, businessDateTo: period.to } };
};

export const defaultBusinessPeriod = (today: Date): BusinessPeriod => {
  const year = today.getFullYear();
  const month = today.getMonth() - DEFAULT_HISTORY_MONTHS;

  const lastDayOfMonth = new Date(year, month + 1, 0).getDate();
  const from = new Date(year, month, Math.min(today.getDate(), lastDayOfMonth));

  return { from: toDateInput(from), to: toDateInput(today) };
};
