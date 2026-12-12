import { messages } from '@omf-mes/i18n';

const t = messages.traceTree.period;

export const DEFAULT_PERIOD_DAYS = 30;
export const MAX_PERIOD_DAYS = 366;

export interface Period {
  from: string;
  to: string;
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const toUtcMs = (date: string): number => Date.parse(`${date}T00:00:00Z`);

const formatUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export const validatePeriod = ({ from, to }: Period): string | null => {
  if (!DATE_PATTERN.test(from)) return t.required;
  if (!DATE_PATTERN.test(to)) return t.invalid;
  if (to < from) return t.reversed;
  return (toUtcMs(to) - toUtcMs(from)) / DAY_MS + 1 > MAX_PERIOD_DAYS ? t.tooLong : null;
};

export const defaultPeriod = (today: string, days = DEFAULT_PERIOD_DAYS): Period => ({
  from: formatUtc(toUtcMs(today) - (days - 1) * DAY_MS),
  to: today,
});
