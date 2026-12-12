import { messages } from '@omf-mes/i18n';

import { plantToday } from '../../patterns/plant-time';

const t = messages.shipmentSchedule;

export interface PeriodInput {
  from: string;
  to: string;
}

export const EMPTY_PERIOD: PeriodInput = { from: '', to: '' };

export const defaultPeriod = (now: Date = new Date()): PeriodInput => ({
  from: plantToday(now),
  to: '',
});

export const readPeriodOrDefault = (params: URLSearchParams): PeriodInput =>
  params.has('shipDateFrom')
    ? readPeriod(params)
    : { ...readPeriod(params), from: defaultPeriod().from };

export interface PeriodQuery {
  shipDateFrom: string;
  shipDateTo?: string;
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

export const readPeriod = (params: URLSearchParams): PeriodInput => ({
  from: params.get('shipDateFrom') ?? '',
  to: params.get('shipDateTo') ?? '',
});

export const validatePeriod = (input: PeriodInput): string | null => {
  if (input.from === '') return t.reasons.periodRequired;
  if (!isDate(input.from)) return t.reasons.periodInvalid;
  if (input.to !== '' && !isDate(input.to)) return t.reasons.periodInvalid;

  if (input.to !== '' && input.to < input.from) return t.reasons.periodReversed;

  return null;
};

export const isPeriodRequiredReason = (reason: string | null): boolean =>
  reason === t.reasons.periodRequired;

export const isPeriodEndReason = (input: PeriodInput): boolean =>
  input.to !== '' && (!isDate(input.to) || (isDate(input.from) && input.to < input.from));

export const toPeriodQuery = (input: PeriodInput): PeriodQuery => ({
  shipDateFrom: input.from,
  ...(input.to === '' ? {} : { shipDateTo: input.to }),
});
