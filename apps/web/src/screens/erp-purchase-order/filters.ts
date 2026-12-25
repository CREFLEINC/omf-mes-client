import type { paths } from '@omf-mes/api-client';

export interface PurchaseOrderFilters {
  q: string;
  supplier: string;
  plant: string;
  status: string;
  orderType: string;
  from: string;
  to: string;
  progress: ProgressFilter;
}

export type ProgressFilter = 'all' | 'open' | 'done';

export const DEFAULT_FILTERS: PurchaseOrderFilters = {
  q: '',
  supplier: '',
  plant: '',
  status: '',
  orderType: '',
  from: '',
  to: '',
  progress: 'all',
};

const TEXT_KEYS = ['q', 'supplier', 'plant', 'status', 'from', 'to'] as const;
const ORDER_TYPE_KEY = 'type';

const readProgress = (params: URLSearchParams): ProgressFilter => {
  const progress = params.get('progress');
  if (progress === 'open' || progress === 'done') return progress;
  return params.get('open') === '1' ? 'open' : 'all';
};

export const readFilters = (params: URLSearchParams): PurchaseOrderFilters => ({
  q: params.get('q') ?? '',
  supplier: params.get('supplier') ?? '',
  plant: params.get('plant') ?? '',
  status: params.get('status') ?? '',
  orderType: params.get(ORDER_TYPE_KEY) ?? '',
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
  const size = Number(params.get('size'));
  return LIST_PAGE_SIZES.find((option) => option === size) ?? null;
};

export const readSelectedId = (params: URLSearchParams): number | null => {
  const id = Number(params.get('sel'));
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

export const toSearchParams = (
  filters: PurchaseOrderFilters,
  page: number,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const params = new URLSearchParams();
  TEXT_KEYS.forEach((key) => {
    const value = filters[key].trim();
    if (value !== '') params.set(key, value);
  });
  const orderType = filters.orderType.trim();
  if (orderType !== '') params.set(ORDER_TYPE_KEY, orderType);
  if (filters.progress !== 'all') params.set('progress', filters.progress);
  if (page > 1) params.set('page', String(page));
  if (size !== null) params.set('size', String(size));
  return params;
};

export const toSelectionSearchParams = (
  current: URLSearchParams,
  purchaseOrderId: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  next.set('sel', String(purchaseOrderId));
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

export type PurchaseOrderListQuery = Pick<
  NonNullable<paths['/logistics/purchase-orders']['get']['parameters']['query']>,
  | 'q'
  | 'supplierId'
  | 'plantId'
  | 'statusCode'
  | 'erpOrderTypeCode'
  | 'orderDateFrom'
  | 'orderDateTo'
  | 'openOnly'
  | 'progress'
  | 'sort'
  | 'page'
  | 'size'
>;

export const SORTABLE_KEYS = ['orderDate', 'expectedReceiptDate'] as const;
export type SortableKey = (typeof SORTABLE_KEYS)[number];
export type ListSort = `${SortableKey},${'asc' | 'desc'}`;

export const readListSort = (params: URLSearchParams): ListSort | null => {
  const raw = params.get('sort') ?? '';
  const [key, direction] = raw.split(',');
  return SORTABLE_KEYS.some((sortable) => sortable === key) &&
    (direction === 'asc' || direction === 'desc')
    ? (raw as ListSort)
    : null;
};

export const withListSort = (params: URLSearchParams, sort: ListSort | null): URLSearchParams => {
  if (sort === null) params.delete('sort');
  else params.set('sort', sort);
  return params;
};

export const LIST_PAGE_SIZE = 100;

export const toListQuery = (
  filters: PurchaseOrderFilters,
  page: number,
  size: ListPageSize | null = null,
): PurchaseOrderListQuery => {
  const query: PurchaseOrderListQuery = { page, size: size ?? LIST_PAGE_SIZE };
  const q = filters.q.trim();
  if (q !== '') query.q = q;
  const supplierId = toId(filters.supplier);
  if (supplierId !== undefined) query.supplierId = supplierId;
  const plantId = toId(filters.plant);
  if (plantId !== undefined) query.plantId = plantId;
  if (filters.status !== '') query.statusCode = filters.status;
  if (filters.orderType !== '') query.erpOrderTypeCode = filters.orderType;
  if (filters.from !== '') query.orderDateFrom = filters.from;
  if (filters.to !== '') query.orderDateTo = filters.to;
  if (filters.progress === 'open') {
    query.openOnly = true;
    query.progress = 'OPEN';
  }
  if (filters.progress === 'done') query.progress = 'COMPLETED';
  return query;
};
