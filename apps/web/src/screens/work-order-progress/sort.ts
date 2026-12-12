import { type PeriodInput, resolvePeriod } from './period';

export const SORT_KEYS = [
  'workOrderNo',
  'plannedStartAt',
  'statusCode',
  'priorityNo',
  'achievementRate',
] as const;

export type SortKey = (typeof SORT_KEYS)[number];
export type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: SortKey;
  direction: SortDirection;
}

export const DEFAULT_SORT: SortState = { key: 'plannedStartAt', direction: 'asc' };

export const isWidePeriod = (period: PeriodInput): boolean => {
  const state = resolvePeriod(period, 0);
  return state.kind === 'ready' && state.warning !== null;
};

export const isSortKeyAllowed = (key: SortKey, period: PeriodInput): boolean =>
  key !== 'achievementRate' || !isWidePeriod(period);

export const parseSort = (raw: string | null, period: PeriodInput): SortState => {
  const [key, direction] = (raw?.trim() ?? '').split(',');
  const isKnown = SORT_KEYS.includes(key as SortKey);

  if (!isKnown || !isSortKeyAllowed(key as SortKey, period)) return DEFAULT_SORT;

  return { key: key as SortKey, direction: direction === 'desc' ? 'desc' : 'asc' };
};

export const toSortParam = (
  sort: SortState,
  period: PeriodInput,
): `${SortKey},${SortDirection}` => {
  const safe = isSortKeyAllowed(sort.key, period) ? sort : DEFAULT_SORT;

  return `${safe.key},${safe.direction}`;
};
