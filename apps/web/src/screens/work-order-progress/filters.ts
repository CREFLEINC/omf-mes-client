import {
  defaultPeriod,
  isPeriodDate,
  periodLockReason,
  type PeriodInput,
  resolvePeriod,
} from './period';
import { parseSort, type SortState, toSortParam } from './sort';

export interface ProgressFilters extends PeriodInput {
  productionLineId: string;
  statusCode: string;
  processId: string;
  keyword: string;
  itemQ: string;
  shiftId: string;
  includeCancelled: boolean;
  includeBomChildren: boolean;
}

export const CANCELLED_STATUS = 'CANCELLED';

export type ProgressView = 'table' | 'timeline';

export const PAGE_SIZE = 100;

export interface ProgressListQuery {
  plannedStartFrom: string;
  plannedStartTo: string;
  plantId?: number;
  productionLineId?: number;
  statusCode?: string;
  processId?: number;
  q?: string;
  itemQ?: string;
  includeBomChildren?: true;
  plannedShiftId?: number;
  sort: ReturnType<typeof toSortParam>;
  page?: number;
  size: number;
  withProgress: true;
  withSummary: true;
}

export interface StatusCountQuery {
  plannedStartFrom: string;
  plannedStartTo: string;
  plantId?: number;
  productionLineId?: number;
  processId?: number;
  q?: string;
  itemQ?: string;
  includeBomChildren?: true;
  plannedShiftId?: number;
  statusCode?: string;
  size: 1;
  withSummary: true;
}

const KEYS = {
  from: 'from',
  to: 'to',
  productionLineId: 'line',
  statusCode: 'st',
  processId: 'proc',
  keyword: 'q',
  itemQ: 'item',
  shiftId: 'shift',
  includeCancelled: 'cancel',
  includeBomChildren: 'bom',
  sort: 'sort',
  page: 'page',
  selected: 'workOrderId',
  view: 'view',
  detailTab: 'tab',
} as const;

export const DETAIL_TABS = ['info', 'results', 'inputs', 'issues', 'quality', 'close'] as const;

export type DetailTab = (typeof DETAIL_TABS)[number];

export const WORK_ORDER_PROGRESS_PATH = '/production/work-order-progress';

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifier = (raw: string): boolean => {
  const parsed = Number(raw);
  return POSITIVE_INTEGER.test(raw) && Number.isSafeInteger(parsed) && parsed >= 1;
};

const identifierOf = (raw: string | null): string => {
  const value = raw?.trim() ?? '';
  return isIdentifier(value) ? value : '';
};

const dateOf = (value: string | null): string => {
  const date = value?.trim() ?? '';
  return isPeriodDate(date) ? date : '';
};

export const readFilters = (params: URLSearchParams, today: Date): ProgressFilters => {
  const from = dateOf(params.get(KEYS.from));
  const to = dateOf(params.get(KEYS.to));
  const fallback = defaultPeriod(today);
  const period = periodLockReason({ from, to }) === null ? { from, to } : fallback;
  const itemQ = params.get(KEYS.itemQ)?.trim() ?? '';

  return {
    ...period,
    productionLineId: identifierOf(params.get(KEYS.productionLineId)),
    statusCode: params.get(KEYS.statusCode)?.trim() ?? '',
    processId: identifierOf(params.get(KEYS.processId)),
    keyword: params.get(KEYS.keyword)?.trim() ?? '',
    itemQ,
    shiftId: identifierOf(params.get(KEYS.shiftId)),
    includeCancelled: params.get(KEYS.includeCancelled) === '1',
    includeBomChildren: itemQ !== '' && params.get(KEYS.includeBomChildren) === '1',
  };
};

export const readView = (params: URLSearchParams): ProgressView =>
  params.get(KEYS.view) === 'timeline' ? 'timeline' : 'table';

export const readSort = (params: URLSearchParams, period: PeriodInput): SortState =>
  parseSort(params.get(KEYS.sort), period);

export const readDetailTab = (params: URLSearchParams): DetailTab =>
  DETAIL_TABS.find((tab) => tab === params.get(KEYS.detailTab)) ?? 'info';

export const withDetailTab = (current: URLSearchParams, tab: DetailTab): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.detailTab, tab === 'info' ? '' : tab);
  return next;
};

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(KEYS.page) ?? '';
  return isIdentifier(raw) ? Number(raw) : 1;
};

export const readSelectedWorkOrderId = (params: URLSearchParams): number | null => {
  const raw = identifierOf(params.get(KEYS.selected));
  return raw === '' ? null : Number(raw);
};

const optionalNumber = (raw: string): number | undefined => (raw === '' ? undefined : Number(raw));

const optionalText = (raw: string): string | undefined => (raw === '' ? undefined : raw);

export const hasBomChildren = (
  filters: Pick<ProgressFilters, 'itemQ' | 'includeBomChildren'>,
): boolean => filters.includeBomChildren && filters.itemQ.trim() !== '';

const scopeOf = (
  filters: ProgressFilters,
): Pick<
  ProgressListQuery,
  'productionLineId' | 'processId' | 'q' | 'itemQ' | 'includeBomChildren' | 'plannedShiftId'
> => ({
  ...(optionalNumber(filters.productionLineId) === undefined
    ? {}
    : { productionLineId: Number(filters.productionLineId) }),
  ...(optionalNumber(filters.processId) === undefined
    ? {}
    : { processId: Number(filters.processId) }),
  ...(optionalText(filters.keyword) === undefined ? {} : { q: filters.keyword }),
  ...(optionalText(filters.itemQ) === undefined ? {} : { itemQ: filters.itemQ }),
  ...(hasBomChildren(filters) ? { includeBomChildren: true as const } : {}),
  ...(optionalNumber(filters.shiftId) === undefined
    ? {}
    : { plannedShiftId: Number(filters.shiftId) }),
});

const excludesCancelled = (filters: ProgressFilters): boolean =>
  !filters.includeCancelled && filters.statusCode !== CANCELLED_STATUS;

const withoutCancelled = (statusCodes: readonly string[] | null): string | undefined | null => {
  if (statusCodes === null) return null;
  const kept = statusCodes.filter((code) => code !== CANCELLED_STATUS);
  return kept.length === 0 || kept.length === statusCodes.length ? undefined : kept.join(',');
};

export const toProgressListQuery = (
  filters: ProgressFilters,
  sort: SortState,
  page: number,
  offsetMinutes: number,
  size: number = PAGE_SIZE,
  statusCodes: readonly string[] | null = [],
): ProgressListQuery | null => {
  const period = resolvePeriod(filters, offsetMinutes);
  if (period.kind !== 'ready') return null;
  const statusCode =
    optionalText(filters.statusCode) ??
    (excludesCancelled(filters) ? withoutCancelled(statusCodes) : undefined);
  if (statusCode === null) return null;

  return {
    plannedStartFrom: period.bounds.from,
    plannedStartTo: period.bounds.to,
    ...scopeOf(filters),
    ...(statusCode === undefined ? {} : { statusCode }),
    sort: toSortParam(sort, filters),
    ...(page > 1 ? { page } : {}),
    size,
    withProgress: true,
    withSummary: true,
  };
};

export const toStatusCountQuery = (
  filters: ProgressFilters,
  offsetMinutes: number,
  statusCodes: readonly string[] | null = [],
): StatusCountQuery | null => {
  if (filters.statusCode === '') return null;

  const period = resolvePeriod(filters, offsetMinutes);
  if (period.kind !== 'ready') return null;
  const statusCode = excludesCancelled(filters) ? withoutCancelled(statusCodes) : undefined;
  if (statusCode === null) return null;

  return {
    plannedStartFrom: period.bounds.from,
    plannedStartTo: period.bounds.to,
    ...scopeOf(filters),
    ...(statusCode === undefined ? {} : { statusCode }),
    size: 1,
    withSummary: true,
  };
};

const replace = (params: URLSearchParams, key: string, value: string): void => {
  if (value === '') params.delete(key);
  else params.set(key, value);
};

export const toAppliedSearchParams = (
  current: URLSearchParams,
  filters: ProgressFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.from, dateOf(filters.from));
  replace(next, KEYS.to, dateOf(filters.to));
  replace(next, KEYS.productionLineId, filters.productionLineId.trim());
  replace(next, KEYS.statusCode, filters.statusCode.trim());
  replace(next, KEYS.processId, filters.processId.trim());
  replace(next, KEYS.keyword, filters.keyword.trim());
  replace(next, KEYS.itemQ, filters.itemQ.trim());
  replace(next, KEYS.shiftId, filters.shiftId.trim());
  replace(next, KEYS.includeCancelled, filters.includeCancelled ? '1' : '');
  replace(next, KEYS.includeBomChildren, hasBomChildren(filters) ? '1' : '');
  replace(next, KEYS.page, page > 1 ? String(page) : '');
  next.delete(KEYS.selected);

  return next;
};

export const withPeriod = (current: URLSearchParams, period: PeriodInput): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.from, dateOf(period.from));
  replace(next, KEYS.to, dateOf(period.to));

  return next;
};

export const withSort = (current: URLSearchParams, sort: SortState): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.sort, `${sort.key},${sort.direction}`);
  next.delete(KEYS.page);

  return next;
};

export const withView = (current: URLSearchParams, view: ProgressView): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.view, view === 'timeline' ? 'timeline' : '');
  next.delete(KEYS.page);

  return next;
};

export const withPage = (current: URLSearchParams, page: number): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.page, page > 1 ? String(page) : '');
  return next;
};

export const WORK_ORDER_PROGRESS_SCREEN_PATH = '/production/work-order-progress';
export const workOrderProgressEntryPath = (workOrderId: number): string =>
  `${WORK_ORDER_PROGRESS_SCREEN_PATH}?${KEYS.selected}=${String(workOrderId)}`;

export const withSelectedWorkOrder = (
  current: URLSearchParams,
  workOrderId: number | null,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.selected, workOrderId === null ? '' : String(workOrderId));
  return next;
};
