import type { components, paths } from '@omf-mes/api-client';

import { PLANT_UTC_OFFSET, toPlantDateTimeParts } from '../../patterns/plant-time';
import { KIND_KEY } from './kind';

export type IncomingRejection = components['schemas']['IncomingRejection'];
export type IncomingRejectionEvent = components['schemas']['IncomingRejectionEvent'];
export type StageCode = IncomingRejection['stageCode'];
export type OriginCode = IncomingRejection['originCode'];

export type IncomingRejectionQuery = NonNullable<
  paths['/quality/incoming-rejections']['get']['parameters']['query']
>;

export const STAGE_CODES: readonly StageCode[] = [
  'AWAITING_DISPOSITION',
  'AWAITING_EXECUTION',
  'AWAITING_REPLACEMENT',
  'DONE',
];
export const ORIGIN_CODES: readonly OriginCode[] = ['SUPPLIER', 'TRANSFER', 'RETURNED'];

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

const isDate = (value: string): boolean =>
  DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

const dayOf = (value: string, days: number): string =>
  new Date(Date.parse(`${value}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

export interface DayRange {
  from: string;
  to: string;
}

export const lastMonth = (now: Date): DayRange => {
  const to = toPlantDateTimeParts(now.toISOString())?.date ?? now.toISOString().slice(0, 10);
  const [year = 0, month = 1, day = 1] = to.split('-').map(Number);
  const lastDayOfPreviousMonth = new Date(Date.UTC(year, month - 1, 0)).getUTCDate();
  const from = new Date(Date.UTC(year, month - 2, Math.min(day, lastDayOfPreviousMonth)));
  return { from: from.toISOString().slice(0, 10), to };
};

export const readDayRange = (params: URLSearchParams, now: Date): DayRange => {
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  return isDate(from) && isDate(to) && from <= to ? { from, to } : lastMonth(now);
};

export const isDayRange = (range: DayRange): boolean =>
  isDate(range.from) && isDate(range.to) && range.from <= range.to;

export const toInstantRange = (range: DayRange): { from: string; before: string } => ({
  from: `${range.from}T00:00:00${PLANT_UTC_OFFSET}`,
  before: `${dayOf(range.to, 1)}T00:00:00${PLANT_UTC_OFFSET}`,
});

export interface RejectionFilters extends DayRange {
  stageCode: StageCode | '';
  originCode: OriginCode | '';
  supplierId: string;
  itemId: string;
}

const readId = (value: string | null): string =>
  value !== null && /^[1-9]\d*$/.test(value) ? value : '';

export const readRejectionFilters = (params: URLSearchParams, now: Date): RejectionFilters => ({
  ...readDayRange(params, now),
  stageCode: STAGE_CODES.find((code) => code === params.get('st')) ?? '',
  originCode: ORIGIN_CODES.find((code) => code === params.get('og')) ?? '',
  supplierId: readId(params.get('sp')),
  itemId: readId(params.get('it')),
});

export const toRejectionParams = (filters: RejectionFilters): URLSearchParams => {
  const params = new URLSearchParams({
    [KIND_KEY]: 'rejection',
    from: filters.from,
    to: filters.to,
  });
  if (filters.stageCode !== '') params.set('st', filters.stageCode);
  if (filters.originCode !== '') params.set('og', filters.originCode);
  if (filters.supplierId !== '') params.set('sp', filters.supplierId);
  if (filters.itemId !== '') params.set('it', filters.itemId);
  return params;
};

export const toRejectionQuery = (
  filters: RejectionFilters,
  plantId: number | null,
  page: number,
  size: number,
): IncomingRejectionQuery => {
  const range = toInstantRange(filters);
  return {
    openedFrom: range.from,
    openedTo: range.before,
    ...(plantId === null ? {} : { plantId }),
    ...(filters.stageCode === '' ? {} : { stageCode: filters.stageCode }),
    ...(filters.originCode === '' ? {} : { originCode: filters.originCode }),
    ...(filters.supplierId === '' ? {} : { supplierId: Number(filters.supplierId) }),
    ...(filters.itemId === '' ? {} : { itemId: Number(filters.itemId) }),
    page,
    size,
  };
};

export const readPositive = (params: URLSearchParams, key: string): number | null => {
  const id = readId(params.get(key));
  return id === '' ? null : Number(id);
};
