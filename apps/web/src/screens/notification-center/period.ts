import { messages } from '@omf-mes/i18n';

const t = messages.notificationCenter;

export const OPEN_PERIOD_QUERY = {
  occurredFrom: '2000-01-01T00:00:00Z',
  occurredTo: '2999-12-31T23:59:59Z',
} as const;

export const PERIOD_URL_KEYS = { from: 'from', to: 'to' } as const;

export interface NotificationPeriod {
  from: string;
  to: string;
}

export interface PeriodQuery {
  occurredFrom: string;
  occurredTo: string;
}

export type PeriodState =
  { kind: 'ready'; query: PeriodQuery } | { kind: 'blocked'; reason: string };

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (value: number, length: number): string => String(value).padStart(length, '0');

const isCalendarDate = (value: string): boolean => {
  const matched = DATE_PATTERN.exec(value);

  if (matched === null) return false;

  const [year, month, day] = [Number(matched[1]), Number(matched[2]), Number(matched[3])];
  const made = new Date(year, month - 1, day);

  return made.getFullYear() === year && made.getMonth() === month - 1 && made.getDate() === day;
};

export const readPeriod = (params: URLSearchParams): NotificationPeriod => ({
  from: params.get(PERIOD_URL_KEYS.from) ?? '',
  to: params.get(PERIOD_URL_KEYS.to) ?? '',
});

const offsetText = (offsetMinutes: number): string => {
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);

  return `${sign}${pad(Math.floor(absolute / 60), 2)}:${pad(absolute % 60, 2)}`;
};

export const resolvePeriod = (period: NotificationPeriod, now: Date): PeriodState => {
  if (
    (period.from !== '' && !isCalendarDate(period.from)) ||
    (period.to !== '' && !isCalendarDate(period.to))
  ) {
    return { kind: 'blocked', reason: t.reasons.periodInvalid };
  }

  if (period.from !== '' && period.to !== '' && period.to < period.from) {
    return { kind: 'blocked', reason: t.reasons.periodReversed };
  }

  const zone = offsetText(-now.getTimezoneOffset());

  return {
    kind: 'ready',
    query: {
      occurredFrom:
        period.from === '' ? OPEN_PERIOD_QUERY.occurredFrom : `${period.from}T00:00:00${zone}`,
      occurredTo: period.to === '' ? OPEN_PERIOD_QUERY.occurredTo : `${period.to}T23:59:59${zone}`,
    },
  };
};
