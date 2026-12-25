import type { paths } from '@omf-mes/api-client';

import { SOURCE_CODES } from './disposition-codes';
import {
  defaultPeriod,
  isPeriodDate,
  periodLockReason,
  resolvePeriod,
  type PeriodInput,
} from './period';

export interface PendingFilters extends PeriodInput {
  itemId: string;
  severityCode: string;
  statusCode: string;
  sourceCode: string;
}

type PendingQueryParams = NonNullable<
  paths['/quality/nonconformances']['get']['parameters']['query']
>;

export interface PendingListQuery {
  openedFrom: string;
  openedTo: string;
  itemId?: number;
  severityCode?: string;
  statusCode?: string;
  sourceCode?: PendingQueryParams['sourceCode'];
  withoutInspectionRequestOnly?: boolean;
  page?: number;
  size?: number;
}

const KEYS = {
  from: 'from',
  to: 'to',
  itemId: 'item',
  severityCode: 'sev',
  statusCode: 'st',
  sourceCode: 'src',
  page: 'page',
  size: 'size',
  selected: 'nonconformanceId',
} as const;

export const DISPOSITION_SCREEN_PATH = '/quality/dispositions';

export const dispositionEntryPath = (nonconformanceId: number): string =>
  `${DISPOSITION_SCREEN_PATH}?${KEYS.selected}=${String(nonconformanceId)}`;

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifier = (raw: string): boolean => {
  const parsed = Number(raw);
  return POSITIVE_INTEGER.test(raw) && Number.isSafeInteger(parsed) && parsed >= 1;
};

const identifierOf = (raw: string | null): string => {
  const value = raw?.trim() ?? '';
  return isIdentifier(value) ? value : '';
};

const isCodeLike = (value: string): boolean => /^[A-Za-z0-9_.-]{1,64}$/.test(value);

const allowedCode = (value: string | null, allowed: readonly string[] | null): string => {
  const code = value?.trim() ?? '';
  if (code === '') return '';
  if (allowed === null) return isCodeLike(code) ? code : '';
  return allowed.includes(code) ? code : '';
};

const dateOf = (value: string | null): string => {
  const date = value?.trim() ?? '';
  return isPeriodDate(date) ? date : '';
};

export const readPendingFilters = (
  params: URLSearchParams,
  today: Date,
  severityCodes: readonly string[] | null = [],
  statusCodes: readonly string[] | null = [],
): PendingFilters => {
  const from = dateOf(params.get(KEYS.from));
  const to = dateOf(params.get(KEYS.to));
  const fallback = defaultPeriod(today);
  const period = periodLockReason({ from, to }) === null ? { from, to } : fallback;

  return {
    ...period,
    itemId: identifierOf(params.get(KEYS.itemId)),
    severityCode: allowedCode(params.get(KEYS.severityCode), severityCodes),
    statusCode: allowedCode(params.get(KEYS.statusCode), statusCodes),
    sourceCode: allowedCode(params.get(KEYS.sourceCode), SOURCE_CODES),
  };
};

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(KEYS.page) ?? '';
  return isIdentifier(raw) ? Number(raw) : 1;
};

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_PAGE_SIZE: PageSizeOption = 100;

export const readPageSize = (params: URLSearchParams): PageSizeOption => {
  const raw = Number(params.get(KEYS.size));
  return PAGE_SIZE_OPTIONS.find((size) => size === raw) ?? DEFAULT_PAGE_SIZE;
};

export const withPageSize = (current: URLSearchParams, size: PageSizeOption): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.size, size === DEFAULT_PAGE_SIZE ? '' : String(size));
  next.delete(KEYS.page);
  return next;
};

export const readSelectedNonconformanceId = (params: URLSearchParams): number | null => {
  const raw = identifierOf(params.get(KEYS.selected));
  return raw === '' ? null : Number(raw);
};

const replace = (params: URLSearchParams, key: string, value: string): void => {
  if (value === '') params.delete(key);
  else params.set(key, value);
};

export const toAppliedSearchParams = (
  current: URLSearchParams,
  filters: PendingFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.from, dateOf(filters.from));
  replace(next, KEYS.to, dateOf(filters.to));
  replace(next, KEYS.itemId, filters.itemId.trim());
  replace(next, KEYS.severityCode, filters.severityCode.trim());
  replace(next, KEYS.statusCode, filters.statusCode.trim());
  replace(next, KEYS.sourceCode, filters.sourceCode.trim());
  replace(next, KEYS.page, page > 1 ? String(page) : '');
  next.delete(KEYS.selected);

  return next;
};

export const withSelectedNonconformance = (
  current: URLSearchParams,
  nonconformanceId: number | null,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.selected, nonconformanceId === null ? '' : String(nonconformanceId));
  return next;
};

export const toPendingListQuery = (
  filters: PendingFilters,
  page: number,
  offsetMinutes: number,
  size: number = DEFAULT_PAGE_SIZE,
): PendingListQuery | null => {
  const period = resolvePeriod({ from: filters.from, to: filters.to }, offsetMinutes);
  if (period.kind === 'blocked') return null;

  return {
    openedFrom: period.bounds.from,
    openedTo: period.bounds.to,
    ...(filters.itemId === '' ? {} : { itemId: Number(filters.itemId) }),
    ...(filters.severityCode === '' ? {} : { severityCode: filters.severityCode }),
    ...(filters.statusCode === '' ? {} : { statusCode: filters.statusCode }),
    ...(filters.sourceCode === ''
      ? {}
      : { sourceCode: filters.sourceCode as PendingQueryParams['sourceCode'] }),
    ...(page > 1 ? { page } : {}),
    size,
  };
};
