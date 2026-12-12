import { toPlantDateTimeParts } from '../../patterns/plant-time';

export interface DashboardFilters {
  dateFrom: string;
  dateTo: string;
  plant: string;
}

export const EMPTY_FILTERS: DashboardFilters = { dateFrom: '', dateTo: '', plant: '' };

export const MAX_PERIOD_DAYS = 92;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const isPositiveInteger = (value: string): boolean => /^\d+$/.test(value) && Number(value) > 0;

const isDate = (value: string): boolean =>
  DATE_PATTERN.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`));

export const readFilters = (params: URLSearchParams): DashboardFilters => {
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const legacy = params.get('baseDate') ?? '';
  const plant = isPositiveInteger(params.get('plant') ?? '') ? (params.get('plant') ?? '') : '';

  if (isDate(from) && isDate(to)) return { dateFrom: from, dateTo: to, plant };
  if (isDate(legacy)) return { dateFrom: legacy, dateTo: legacy, plant };

  return { dateFrom: '', dateTo: '', plant };
};

export const toSearchParams = (filters: DashboardFilters): URLSearchParams => {
  const params = new URLSearchParams();

  if (filters.dateFrom !== '' && filters.dateTo !== '') {
    params.set('from', filters.dateFrom);
    params.set('to', filters.dateTo);
  }
  if (filters.plant !== '') params.set('plant', filters.plant);

  return params;
};

export interface DashboardFilterQuery {
  dateFrom?: string;
  dateTo?: string;
  plantId?: number;
}

export const toFilterQuery = (filters: DashboardFilters): DashboardFilterQuery => ({
  ...(filters.dateFrom === '' || filters.dateTo === ''
    ? {}
    : { dateFrom: filters.dateFrom, dateTo: filters.dateTo }),
  ...(filters.plant === '' ? {} : { plantId: Number(filters.plant) }),
});

export const toDrilldownParams = (
  filters: DashboardFilters,
  resolvedBaseDate: string | null,
): URLSearchParams => {
  const params = new URLSearchParams();
  const baseDate = filters.dateTo === '' ? (resolvedBaseDate ?? '') : filters.dateTo;

  if (baseDate !== '') params.set('baseDate', baseDate);
  if (filters.plant !== '') params.set('plantId', filters.plant);

  return params;
};

export const addDays = (date: string, days: number): string => {
  const time = Date.parse(`${date}T00:00:00Z`) + days * 86_400_000;

  return new Date(time).toISOString().slice(0, 10);
};

export const periodDays = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;

export const plantToday = (now: Date = new Date()): string =>
  toPlantDateTimeParts(now.toISOString())?.date ?? now.toISOString().slice(0, 10);

export type QuickPeriod = 'today' | 'yesterday' | 'last7' | 'thisMonth';

export const QUICK_PERIODS: readonly QuickPeriod[] = ['today', 'yesterday', 'last7', 'thisMonth'];

export const quickPeriodOf = (quick: QuickPeriod, today: string): [string, string] => {
  switch (quick) {
    case 'today':
      return [today, today];
    case 'yesterday':
      return [addDays(today, -1), addDays(today, -1)];
    case 'last7':
      return [addDays(today, -6), today];
    case 'thisMonth':
      return [`${today.slice(0, 8)}01`, today];
  }
};

export type PeriodProblem = 'order' | 'tooLong' | 'future';

export const periodProblemOf = (from: string, to: string, today: string): PeriodProblem | null => {
  if (from > to) return 'order';
  if (to > today) return 'future';
  if (periodDays(from, to) > MAX_PERIOD_DAYS) return 'tooLong';

  return null;
};

export const isSingleDay = (filters: DashboardFilters): boolean =>
  filters.dateFrom === '' || filters.dateFrom === filters.dateTo;

export const isLivePeriod = (filters: DashboardFilters, today: string): boolean =>
  filters.dateTo === '' || filters.dateTo >= today;
