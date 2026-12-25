export interface SalesOrderFilters {
  q: string;
  customer: string;
  status: string;
  from: string;
  to: string;
  unassignedOnly: boolean;
  progress: ProgressFilter;
}

export type ProgressFilter = 'all' | 'open' | 'done';

export const DEFAULT_FILTERS: SalesOrderFilters = {
  q: '',
  customer: '',
  status: '',
  from: '',
  to: '',
  unassignedOnly: false,
  progress: 'all',
};

const TEXT_KEYS = ['q', 'customer', 'status', 'from', 'to'] as const;

const readProgress = (params: URLSearchParams): ProgressFilter => {
  const progress = params.get('progress');
  return progress === 'open' || progress === 'done' ? progress : 'all';
};

export const readFilters = (params: URLSearchParams): SalesOrderFilters => ({
  q: params.get('q') ?? '',
  customer: params.get('customer') ?? '',
  status: params.get('status') ?? '',
  from: params.get('from') ?? '',
  to: params.get('to') ?? '',
  unassignedOnly: params.get('unassigned') === '1',
  progress: readProgress(params),
});

export const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get('page'));
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
};

export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readSize = (params: URLSearchParams): ListPageSize | null => {
  const size = Number(params.get('size'));
  return LIST_PAGE_SIZES.find((option) => option === size) ?? null;
};

export const readSelectedId = (params: URLSearchParams): number | null => {
  const id = Number(params.get('sel'));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export const toSearchParams = (
  filters: SalesOrderFilters,
  page: number,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const params = new URLSearchParams();
  TEXT_KEYS.forEach((key) => {
    const value = filters[key].trim();
    if (value !== '') params.set(key, value);
  });
  if (filters.unassignedOnly) params.set('unassigned', '1');
  if (filters.progress !== 'all') params.set('progress', filters.progress);
  if (page > 1) params.set('page', String(page));
  if (size !== null) params.set('size', String(size));
  return params;
};

export const toSelectionSearchParams = (
  current: URLSearchParams,
  salesOrderId: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  next.set('sel', String(salesOrderId));
  return next;
};

export const toClearedSelectionSearchParams = (current: URLSearchParams): URLSearchParams => {
  const next = new URLSearchParams(current);
  next.delete('sel');
  return next;
};

const toId = (value: string): number | undefined => {
  const id = Number(value);
  return value !== '' && Number.isSafeInteger(id) && id > 0 ? id : undefined;
};

export interface SalesOrderListQuery {
  q?: string;
  customerId?: number;
  statusCode?: string;
  orderDateFrom?: string;
  orderDateTo?: string;
  unassignedOnly?: boolean;
  progress?: 'OPEN' | 'COMPLETED';
  page?: number;
  size?: number;
}

export const LIST_PAGE_SIZE = 100;

export const toListQuery = (
  filters: SalesOrderFilters,
  page: number,
  size: ListPageSize | null = null,
): SalesOrderListQuery => {
  const query: SalesOrderListQuery = { page, size: size ?? LIST_PAGE_SIZE };
  const q = filters.q.trim();
  if (q !== '') query.q = q;
  const customerId = toId(filters.customer);
  if (customerId !== undefined) query.customerId = customerId;
  const status = filters.status.trim();
  if (status !== '') query.statusCode = status;
  if (filters.from !== '') query.orderDateFrom = filters.from;
  if (filters.to !== '') query.orderDateTo = filters.to;
  if (filters.unassignedOnly) query.unassignedOnly = true;
  if (filters.progress === 'open') query.progress = 'OPEN';
  if (filters.progress === 'done') query.progress = 'COMPLETED';
  return query;
};
