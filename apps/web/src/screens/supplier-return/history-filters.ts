import { SUPPLIER_RETURN_ISSUE_TYPE_CODE } from './auto-fill';
import {
  LIST_PAGE_SIZES,
  normalizeText,
  PAGE_SIZE,
  readDateFilter,
  readNumberFilter,
  type ListPageSize,
} from './filters';
import { TAB_KEY } from './tabs';

export interface HistoryFilters {
  supplier: string;
  warehouse: string;
  from: string;
  to: string;
  status: string;
  q: string;
}

export const DEFAULT_HISTORY_FILTERS: HistoryFilters = {
  supplier: '',
  warehouse: '',
  from: '',
  to: '',
  status: '',
  q: '',
};

const HISTORY_URL_KEYS = {
  supplier: 'isup',
  warehouse: 'iwh',
  from: 'ifrom',
  to: 'ito',
  status: 'ist',
  q: 'iq',
  page: 'ipage',
  size: 'isize',
} as const;

const GOODS_ISSUE_KEY = 'gi';

export const readHistoryFilters = (params: URLSearchParams): HistoryFilters => ({
  supplier: readNumberFilter(params.get(HISTORY_URL_KEYS.supplier) ?? ''),
  warehouse: readNumberFilter(params.get(HISTORY_URL_KEYS.warehouse) ?? ''),
  from: readDateFilter(params.get(HISTORY_URL_KEYS.from) ?? ''),
  to: readDateFilter(params.get(HISTORY_URL_KEYS.to) ?? ''),
  status: normalizeText(params.get(HISTORY_URL_KEYS.status) ?? ''),
  q: params.get(HISTORY_URL_KEYS.q) ?? '',
});

export const readHistoryPage = (params: URLSearchParams): number => {
  const raw = readNumberFilter(params.get(HISTORY_URL_KEYS.page) ?? '');

  return raw === '' ? 1 : Number(raw);
};

export const readHistoryPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(HISTORY_URL_KEYS.size)) ?? PAGE_SIZE;

export const readSelectedIssueId = (params: URLSearchParams): number | null => {
  const raw = readNumberFilter(params.get(GOODS_ISSUE_KEY) ?? '');

  return raw === '' ? null : Number(raw);
};

export const withSelectedIssue = (
  params: URLSearchParams,
  goodsIssueId: number | null,
): URLSearchParams => {
  const next = new URLSearchParams(params);

  if (goodsIssueId === null) next.delete(GOODS_ISSUE_KEY);
  else next.set(GOODS_ISSUE_KEY, String(goodsIssueId));

  return next;
};

export const withHistoryQuery = (
  params: URLSearchParams,
  filters: HistoryFilters,
  page: number,
  size: number,
): URLSearchParams => {
  const next = withSelectedIssue(params, null);

  const entries: [string, string][] = [
    [HISTORY_URL_KEYS.supplier, readNumberFilter(filters.supplier)],
    [HISTORY_URL_KEYS.warehouse, readNumberFilter(filters.warehouse)],
    [HISTORY_URL_KEYS.from, readDateFilter(filters.from)],
    [HISTORY_URL_KEYS.to, readDateFilter(filters.to)],
    [HISTORY_URL_KEYS.status, normalizeText(filters.status)],
    [HISTORY_URL_KEYS.q, normalizeText(filters.q)],
    [HISTORY_URL_KEYS.page, page > 1 ? String(page) : ''],
    [HISTORY_URL_KEYS.size, size === PAGE_SIZE ? '' : String(size)],
  ];

  for (const [key, value] of entries) {
    if (value === '') next.delete(key);
    else next.set(key, value);
  }

  return next;
};

export const historyParamsOf = (goodsIssueId: number): URLSearchParams =>
  withSelectedIssue(new URLSearchParams({ [TAB_KEY]: 'history' }), goodsIssueId);

export interface HistoryQuery {
  issueTypeCode: string;
  supplierId?: number;
  sourceWarehouseId?: number;
  issuedAtFrom?: string;
  issuedAtTo?: string;
  statusCode?: string;
  q?: string;
  page?: number;
  size: number;
}

export const toHistoryQuery = (
  filters: HistoryFilters,
  page: number,
  size: number,
): HistoryQuery => {
  const query = normalizeText(filters.q);

  return {
    issueTypeCode: SUPPLIER_RETURN_ISSUE_TYPE_CODE,
    ...(filters.supplier === '' ? {} : { supplierId: Number(filters.supplier) }),
    ...(filters.warehouse === '' ? {} : { sourceWarehouseId: Number(filters.warehouse) }),
    ...(filters.from === '' ? {} : { issuedAtFrom: filters.from }),
    ...(filters.to === '' ? {} : { issuedAtTo: filters.to }),
    ...(filters.status === '' ? {} : { statusCode: filters.status }),
    ...(query === '' ? {} : { q: query }),
    ...(page > 1 ? { page } : {}),
    size,
  };
};
