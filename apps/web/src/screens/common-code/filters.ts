import { DEFAULT_PAGE_SIZE } from '../../patterns/page-nav';
import type { CodeGroupFilters, PartnerFilters, ScopedFilters } from './types';

const URL_KEYS = {
  tab: 'tab',
  q: 'q',
  includeInactive: 'inactive',
  page: 'page',
  size: 'size',
} as const;

export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readSize = (params: URLSearchParams): ListPageSize | null =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.size)) ?? null;

const withSize = (next: URLSearchParams, size: ListPageSize | null): URLSearchParams => {
  if (size !== null) next.set(URL_KEYS.size, String(size));

  return next;
};

export const SCOPE_KEYS = {
  businessUnit: 'bu',
  department: 'dept',
} as const;

export type ScopeKey = (typeof SCOPE_KEYS)[keyof typeof SCOPE_KEYS];

export const PARTNER_SELECT_KEY = 'ptn';

const ON = '1';

const POSITIVE_INTEGER = /^\d+$/;

export const readCodeGroupFilters = (params: URLSearchParams): CodeGroupFilters => ({
  q: params.get(URL_KEYS.q) ?? '',
  includeInactive: params.get(URL_KEYS.includeInactive) === ON,
});

export const readPartnerFilters = (params: URLSearchParams): PartnerFilters => ({
  q: params.get(URL_KEYS.q) ?? '',
  includeInactive: params.get(URL_KEYS.includeInactive) === ON,
});

export const readPage = (params: URLSearchParams, key: string = URL_KEYS.page): number => {
  const raw = params.get(key) ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
};

export const readSelectedId = (params: URLSearchParams, key: string): number | null => {
  const raw = params.get(key) ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : null;
};

export const readScopedFilters = (params: URLSearchParams, scopeKey: ScopeKey): ScopedFilters => {
  const scope = params.get(scopeKey) ?? '';

  return {
    q: params.get(URL_KEYS.q) ?? '',
    scopeId: POSITIVE_INTEGER.test(scope) && Number(scope) >= 1 ? scope : '',
    includeInactive: params.get(URL_KEYS.includeInactive) === ON,
  };
};

export const toSearchParams = (
  tabId: string,
  filters: CodeGroupFilters,
  page: number,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const next = new URLSearchParams({ [URL_KEYS.tab]: tabId });

  if (filters.q !== '') next.set(URL_KEYS.q, filters.q);
  if (filters.includeInactive) next.set(URL_KEYS.includeInactive, ON);
  if (page > 1) next.set(URL_KEYS.page, String(page));

  return withSize(next, size);
};

export const toScopedSearchParams = (
  tabId: string,
  scopeKey: ScopeKey,
  filters: ScopedFilters,
  page: number,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const next = new URLSearchParams({ [URL_KEYS.tab]: tabId });

  if (filters.q !== '') next.set(URL_KEYS.q, filters.q);
  if (filters.scopeId !== '') next.set(scopeKey, filters.scopeId);
  if (filters.includeInactive) next.set(URL_KEYS.includeInactive, ON);
  if (page > 1) next.set(URL_KEYS.page, String(page));

  return withSize(next, size);
};

export interface CodeGroupListQuery {
  q?: string;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const toCodeGroupListQuery = (
  filters: CodeGroupFilters,
  page: number,
  size: ListPageSize | null = null,
): CodeGroupListQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  size: size ?? DEFAULT_PAGE_SIZE,
});

export interface DepartmentListQuery {
  q?: string;
  businessUnitId?: number;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const toDepartmentListQuery = (
  filters: ScopedFilters,
  page: number,
  size: ListPageSize | null = null,
): DepartmentListQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.scopeId === '' ? {} : { businessUnitId: Number(filters.scopeId) }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  size: size ?? DEFAULT_PAGE_SIZE,
});

export interface WorkerListQuery {
  q?: string;
  departmentId?: number;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const toWorkerListQuery = (
  filters: ScopedFilters,
  page: number,
  size: ListPageSize | null = null,
): WorkerListQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.scopeId === '' ? {} : { departmentId: Number(filters.scopeId) }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  size: size ?? DEFAULT_PAGE_SIZE,
});

export const toPartnerSearchParams = (
  tabId: string,
  filters: PartnerFilters,
  page: number,
  size: ListPageSize | null = null,
): URLSearchParams => {
  const next = new URLSearchParams({ [URL_KEYS.tab]: tabId });

  if (filters.q !== '') next.set(URL_KEYS.q, filters.q);
  if (filters.includeInactive) next.set(URL_KEYS.includeInactive, ON);
  if (page > 1) next.set(URL_KEYS.page, String(page));

  return withSize(next, size);
};

export interface PartnerListQuery {
  q?: string;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const toPartnerListQuery = (
  filters: PartnerFilters,
  page: number,
  size: ListPageSize | null = null,
): PartnerListQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  size: size ?? DEFAULT_PAGE_SIZE,
});

export const hasAnyPartnerFilter = (filters: PartnerFilters): boolean =>
  filters.q !== '' || filters.includeInactive;

export const hasAnyFilter = (filters: CodeGroupFilters): boolean =>
  filters.q !== '' || filters.includeInactive;

export const hasAnyScopedFilter = (filters: ScopedFilters): boolean =>
  filters.q !== '' || filters.scopeId !== '' || filters.includeInactive;
