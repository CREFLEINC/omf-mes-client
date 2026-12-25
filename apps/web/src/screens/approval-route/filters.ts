import type { paths } from '@omf-mes/api-client';

import { DEFAULT_PAGE_SIZE } from '../../patterns/page-nav';
import type { RouteFilters } from './types';

const URL_KEYS = {
  approvalTypeCode: 'ty',
  businessUnitId: 'bu',
  includeInactive: 'inactive',
  q: 'q',
  page: 'page',
  size: 'size',
  selected: 'ar',
  create: 'new',
} as const;

const ON = '1';

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifier = (raw: string): boolean => POSITIVE_INTEGER.test(raw) && Number(raw) >= 1;

export const DEFAULT_FILTERS: RouteFilters = {
  approvalTypeCode: '',
  businessUnitId: '',
  includeInactive: false,
  q: '',
};

export const readFilters = (params: URLSearchParams): RouteFilters => {
  const businessUnitId = params.get(URL_KEYS.businessUnitId) ?? '';

  return {
    approvalTypeCode: params.get(URL_KEYS.approvalTypeCode) ?? '',
    businessUnitId: isIdentifier(businessUnitId) ? businessUnitId : '',
    includeInactive: params.get(URL_KEYS.includeInactive) === ON,
    q: params.get(URL_KEYS.q) ?? '',
  };
};

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(URL_KEYS.page) ?? '';

  return isIdentifier(raw) ? Number(raw) : 1;
};

export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readSize = (params: URLSearchParams): ListPageSize | null =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.size)) ?? null;

export const isCreating = (params: URLSearchParams): boolean => params.get(URL_KEYS.create) === ON;

export const readSelectedRouteId = (params: URLSearchParams): number | null => {
  const raw = params.get(URL_KEYS.selected) ?? '';

  return isIdentifier(raw) ? Number(raw) : null;
};

const keywordOf = (q: string): string => q.trim();

export const toSearchParams = (
  filters: RouteFilters,
  page: number,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const next = new URLSearchParams();
  const keyword = keywordOf(filters.q);

  if (filters.approvalTypeCode !== '')
    next.set(URL_KEYS.approvalTypeCode, filters.approvalTypeCode);
  if (filters.businessUnitId !== '') next.set(URL_KEYS.businessUnitId, filters.businessUnitId);
  if (keyword !== '') next.set(URL_KEYS.q, keyword);
  if (filters.includeInactive) next.set(URL_KEYS.includeInactive, ON);
  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== null) next.set(URL_KEYS.size, String(size));

  return next;
};

export const toSelectionSearchParams = (
  filters: RouteFilters,
  page: number,
  approvalRouteId: number | null,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const next = toSearchParams(filters, page, size);

  if (approvalRouteId !== null) next.set(URL_KEYS.selected, String(approvalRouteId));

  return next;
};

export const toCreateSearchParams = (
  filters: RouteFilters,
  page: number,
  approvalRouteId: number | null,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const next = toSelectionSearchParams(filters, page, approvalRouteId, size);

  next.set(URL_KEYS.create, ON);

  return next;
};

export const withoutSelection = (params: URLSearchParams): URLSearchParams => {
  const next = new URLSearchParams(params);

  next.delete(URL_KEYS.selected);

  return next;
};

type ListQueryParams = NonNullable<paths['/app/approval-routes']['get']['parameters']['query']>;

export type ApprovalTypeCode = NonNullable<ListQueryParams['approvalTypeCode']>;

export interface RouteListQuery {
  approvalTypeCode?: ApprovalTypeCode;
  businessUnitId?: number;
  activeOnly: boolean;
  q?: string;
  page?: number;
  size?: number;
}

export const toRouteListQuery = (
  filters: RouteFilters,
  page: number,
  size: ListPageSize | null = null,
): RouteListQuery => {
  const keyword = keywordOf(filters.q);

  return {
    ...(filters.approvalTypeCode === ''
      ? {}
      : { approvalTypeCode: filters.approvalTypeCode as ApprovalTypeCode }),
    ...(filters.businessUnitId === '' ? {} : { businessUnitId: Number(filters.businessUnitId) }),
    activeOnly: !filters.includeInactive,
    ...(keyword === '' ? {} : { q: keyword }),
    ...(page > 1 ? { page } : {}),
    size: size ?? DEFAULT_PAGE_SIZE,
  };
};
