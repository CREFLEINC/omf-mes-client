import type { RoleFilters, RoleStatus, UserFilters } from './types';

const URL_KEYS = {
  tab: 'tab',
  q: 'q',
  departmentId: 'dept',
  statusCode: 'status',
  includeInactive: 'inactive',
  page: 'page',
  size: 'size',
  appUserId: 'usr',
  roleId: 'rol',
  create: 'new',
} as const;

const CREATE_VALUES = {
  user: 'user',
  role: 'role',
} as const;

export type CreateTarget = keyof typeof CREATE_VALUES;

const ON = '1';

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifier = (raw: string): boolean => POSITIVE_INTEGER.test(raw) && Number(raw) >= 1;

export const readUserFilters = (params: URLSearchParams): UserFilters => {
  const department = params.get(URL_KEYS.departmentId) ?? '';

  return {
    q: params.get(URL_KEYS.q) ?? '',
    departmentId: isIdentifier(department) ? department : '',
    statusCode: params.get(URL_KEYS.statusCode) ?? '',
    includeInactive: params.get(URL_KEYS.includeInactive) === ON,
  };
};

export const readPage = (params: URLSearchParams, key: string = URL_KEYS.page): number => {
  const raw = params.get(key) ?? '';

  return isIdentifier(raw) ? Number(raw) : 1;
};

export const DEFAULT_PAGE_SIZE = 50;

export const LIST_PAGE_SIZES = [10, 20, DEFAULT_PAGE_SIZE] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.size)) ?? DEFAULT_PAGE_SIZE;

export const readSelectedId = (params: URLSearchParams, key: string): number | null => {
  const raw = params.get(key) ?? '';

  return isIdentifier(raw) ? Number(raw) : null;
};

export const readSelectedAppUserId = (params: URLSearchParams): number | null =>
  readSelectedId(params, URL_KEYS.appUserId);

export const readSelectedRoleId = (params: URLSearchParams): number | null =>
  readSelectedId(params, URL_KEYS.roleId);

export const isCreating = (params: URLSearchParams, target: CreateTarget): boolean =>
  params.get(URL_KEYS.create) === CREATE_VALUES[target];

export type Selection =
  | { kind: 'user'; appUserId: number }
  | { kind: 'role'; roleId: number }
  | { kind: 'createUser'; appUserId: number | null }
  | { kind: 'none' };

export const applySelection = (params: URLSearchParams, selection: Selection): void => {
  params.delete(URL_KEYS.appUserId);
  params.delete(URL_KEYS.roleId);
  params.delete(URL_KEYS.create);

  switch (selection.kind) {
    case 'user':
      params.set(URL_KEYS.appUserId, String(selection.appUserId));
      break;
    case 'role':
      params.set(URL_KEYS.roleId, String(selection.roleId));
      break;
    case 'createUser':
      params.set(URL_KEYS.create, CREATE_VALUES.user);
      if (selection.appUserId !== null) {
        params.set(URL_KEYS.appUserId, String(selection.appUserId));
      }
      break;
    case 'none':
      break;
  }
};

export const toUserSearchParams = (
  tabId: string,
  filters: UserFilters,
  page: number,
  size: number = DEFAULT_PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams({ [URL_KEYS.tab]: tabId });

  if (filters.q !== '') next.set(URL_KEYS.q, filters.q);
  if (filters.departmentId !== '') next.set(URL_KEYS.departmentId, filters.departmentId);
  if (filters.statusCode !== '') next.set(URL_KEYS.statusCode, filters.statusCode);
  if (filters.includeInactive) next.set(URL_KEYS.includeInactive, ON);
  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== DEFAULT_PAGE_SIZE) next.set(URL_KEYS.size, String(size));

  return next;
};

export interface UserListQuery {
  q?: string;
  departmentId?: number;
  statusCode?: string;
  includeInactive?: boolean;
  page?: number;
  size?: number;
}

export const toUserListQuery = (
  filters: UserFilters,
  page: number,
  size: number = DEFAULT_PAGE_SIZE,
): UserListQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.departmentId === '' ? {} : { departmentId: Number(filters.departmentId) }),
  ...(filters.statusCode === '' ? {} : { statusCode: filters.statusCode }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(page > 1 ? { page } : {}),
  ...(size === DEFAULT_PAGE_SIZE ? {} : { size }),
});

export const hasAnyUserFilter = (filters: UserFilters): boolean =>
  filters.q !== '' ||
  filters.departmentId !== '' ||
  filters.statusCode !== '' ||
  filters.includeInactive;

const readRoleStatus = (value: string | null): RoleStatus =>
  value === 'active' || value === 'inactive' ? value : '';

export const readRoleFilters = (params: URLSearchParams): RoleFilters => ({
  q: params.get(URL_KEYS.q) ?? '',
  includeInactive: params.get(URL_KEYS.includeInactive) === ON,
  status: readRoleStatus(params.get(URL_KEYS.statusCode)),
});

export const toRoleSearchParams = (
  tabId: string,
  filters: RoleFilters,
  page: number,
  size: number = DEFAULT_PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams({ [URL_KEYS.tab]: tabId });

  if (filters.q !== '') next.set(URL_KEYS.q, filters.q);
  if (filters.includeInactive) next.set(URL_KEYS.includeInactive, ON);
  if (filters.status !== '') next.set(URL_KEYS.statusCode, filters.status);
  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== DEFAULT_PAGE_SIZE) next.set(URL_KEYS.size, String(size));

  return next;
};

export interface RoleListQuery {
  q?: string;
  includeInactive?: boolean;
  isActive?: boolean;
  page?: number;
  size?: number;
}

export const toRoleListQuery = (
  filters: RoleFilters,
  page: number,
  size: number = DEFAULT_PAGE_SIZE,
): RoleListQuery => ({
  ...(filters.q === '' ? {} : { q: filters.q }),
  ...(filters.includeInactive ? { includeInactive: true } : {}),
  ...(filters.status === '' ? {} : { isActive: filters.status === 'active' }),
  ...(page > 1 ? { page } : {}),
  ...(size === DEFAULT_PAGE_SIZE ? {} : { size }),
});

export const hasAnyRoleFilter = (filters: RoleFilters): boolean =>
  filters.q !== '' || filters.includeInactive || filters.status !== '';

export const nextRoleCode = (codes: readonly string[]): string => {
  const numbers = codes
    .map((code) => /^ROLE_(\d+)$/.exec(code)?.[1])
    .filter((value): value is string => value !== undefined)
    .map(Number);
  const next = numbers.length === 0 ? 1 : Math.max(...numbers) + 1;

  return `ROLE_${String(next).padStart(3, '0')}`;
};
