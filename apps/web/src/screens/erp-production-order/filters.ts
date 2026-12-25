import type { ErpProductionOrderListQuery } from './types';

export interface ErpProductionOrderFilters {
  q: string;
  item: string;
  status: string;
  from: string;
  to: string;
  progress: ProgressFilter;
}

export type ProgressFilter = 'all' | 'open' | 'done';

export const DEFAULT_FILTERS: ErpProductionOrderFilters = {
  q: '',
  item: '',
  status: '',
  from: '',
  to: '',
  progress: 'all',
};

const KEYS = ['q', 'item', 'status', 'from', 'to'] as const;

const readProgress = (params: URLSearchParams): ProgressFilter => {
  const progress = params.get('progress');
  return progress === 'open' || progress === 'done' ? progress : 'all';
};

export const readFilters = (params: URLSearchParams): ErpProductionOrderFilters => ({
  q: params.get('q') ?? '',
  item: params.get('item') ?? '',
  status: params.get('status') ?? '',
  from: params.get('from') ?? '',
  to: params.get('to') ?? '',
  progress: readProgress(params),
});

export const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get('page'));
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
};

export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readSize = (params: URLSearchParams): ListPageSize | null => {
  const size = Number(params.get('size') ?? '');
  return LIST_PAGE_SIZES.find((option) => option === size) ?? null;
};

export const toSearchParams = (
  filters: ErpProductionOrderFilters,
  page: number,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const params = new URLSearchParams();
  KEYS.forEach((key) => {
    const value = filters[key].trim();
    if (value !== '') params.set(key, value);
  });
  if (filters.progress !== 'all') params.set('progress', filters.progress);
  if (page > 1) params.set('page', String(page));
  if (size !== null) params.set('size', String(size));
  return params;
};

const toId = (value: string): number | undefined => {
  const id = Number(value);
  return value !== '' && Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

export const isIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
};

export const LIST_PAGE_SIZE = 100;

export const toListQuery = (
  filters: ErpProductionOrderFilters,
  page: number,
  size: ListPageSize | null = null,
): ErpProductionOrderListQuery => {
  const query: ErpProductionOrderListQuery = { page, size: size ?? LIST_PAGE_SIZE };
  const q = filters.q.trim();
  if (q !== '') query.q = q;
  const itemId = toId(filters.item);
  if (itemId !== undefined) query.itemId = itemId;
  if (filters.status !== '') query.statusCode = filters.status;
  if (isIsoDate(filters.from)) query.plannedStartDateFrom = filters.from;
  if (isIsoDate(filters.to)) query.plannedStartDateTo = filters.to;
  if (filters.progress === 'open') query.progress = 'OPEN';
  if (filters.progress === 'done') query.progress = 'COMPLETED';
  return query;
};
