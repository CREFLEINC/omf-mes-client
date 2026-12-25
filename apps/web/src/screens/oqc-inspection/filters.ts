import {
  type InspectionHubStatus,
  toInspectionHubStatus,
} from '../../patterns/inspection-hub-counts';

export const URL_KEYS = {
  itemId: 'it',
  keyword: 'q',
  pendingOnly: 'pd',
  status: 'st',
  judgment: 'jd',
  page: 'page',
  size: 'size',
  selected: 'ir',
} as const;

export const FIXED_AXES = {
  inspectionTypeCode: 'OQC',
} as const;

export const PAGE_SIZE = 100;

export const LIST_PAGE_SIZES = [10, 20, 50, PAGE_SIZE] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

const FIRST_PAGE = 1;

const PENDING_ONLY_DEFAULT = true;

const PENDING_ONLY_OFF = '0';

const POSITIVE_INTEGER = /^\d+$/;

const readIdentifier = (raw: string | null): number | null => {
  if (raw === null || !POSITIVE_INTEGER.test(raw)) return null;

  const value = Number(raw);

  return value >= 1 ? value : null;
};

export const readPage = (params: URLSearchParams): number =>
  readIdentifier(params.get(URL_KEYS.page)) ?? FIRST_PAGE;

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.size)) ?? PAGE_SIZE;

export const readSelectedId = (params: URLSearchParams): number | null =>
  readIdentifier(params.get(URL_KEYS.selected));

export interface QueueFilters {
  itemId: number | null;
  keyword: string;
  pendingOnly: boolean;
  statusCode: InspectionHubStatus | null;
  overallJudgmentCode: string | null;
}

export const QUEUE_STATUSES: readonly InspectionHubStatus[] = [
  'REQUESTED',
  'IN_PROGRESS',
  'COMPLETED',
];

const COMPLETED = 'COMPLETED';

export interface StatusFilters {
  pendingOnly: boolean;
  statusCode: InspectionHubStatus | null;
}

export const EMPTY_FILTERS: QueueFilters = {
  itemId: null,
  keyword: '',
  pendingOnly: PENDING_ONLY_DEFAULT,
  statusCode: null,
  overallJudgmentCode: null,
};

export const withJudgmentFilter = <
  F extends StatusFilters & { overallJudgmentCode: string | null },
>(
  filters: F,
  overallJudgmentCode: string | null,
): F =>
  overallJudgmentCode === null
    ? { ...filters, overallJudgmentCode }
    : {
        ...filters,
        overallJudgmentCode,
        pendingOnly: false,
        statusCode: filters.statusCode === COMPLETED ? filters.statusCode : null,
      };

const withoutJudgment = <F extends object>(filters: F): F =>
  'overallJudgmentCode' in filters ? { ...filters, overallJudgmentCode: null } : filters;

export const withStatus = <F extends StatusFilters>(
  filters: F,
  statusCode: InspectionHubStatus | null,
): F => {
  const next: F = {
    ...filters,
    statusCode,
    pendingOnly: statusCode === COMPLETED ? false : filters.pendingOnly,
  };
  return statusCode === null || statusCode === COMPLETED ? next : withoutJudgment(next);
};

export const withDraft = <F extends StatusFilters>(filters: F, next: Omit<F, 'statusCode'>): F => {
  const merged = {
    ...next,
    statusCode: next.pendingOnly && filters.statusCode === COMPLETED ? null : filters.statusCode,
  } as F;
  return next.pendingOnly ? withoutJudgment(merged) : merged;
};

export const readFilters = (params: URLSearchParams): QueueFilters => ({
  itemId: readIdentifier(params.get(URL_KEYS.itemId)),
  keyword: params.get(URL_KEYS.keyword) ?? '',
  pendingOnly: params.get(URL_KEYS.pendingOnly) !== PENDING_ONLY_OFF,
  statusCode: toInspectionHubStatus(params.get(URL_KEYS.status), QUEUE_STATUSES),
  overallJudgmentCode: readCode(params.get(URL_KEYS.judgment)),
});

export const readCode = (raw: string | null): string | null =>
  raw === null || raw.trim() === '' ? null : raw.trim();

export interface QueueListQuery {
  inspectionTypeCode: string;
  pendingOnly: boolean;
  itemId?: number;
  workOrderId?: number;
  q?: string;
  statusCode?: string;
  overallJudgmentCode?: string;
  requestedAtFrom?: string;
  requestedAtTo?: string;
  page: number;
  size: number;
}

export const toListQuery = (
  filters: QueueFilters,
  page: number,
  size: number = PAGE_SIZE,
): QueueListQuery => {
  const query: QueueListQuery = {
    inspectionTypeCode: FIXED_AXES.inspectionTypeCode,
    pendingOnly: filters.pendingOnly,
    page,
    size,
  };

  if (filters.itemId !== null) query.itemId = filters.itemId;
  if (filters.keyword !== '') query.q = filters.keyword;
  if (filters.statusCode !== null) query.statusCode = filters.statusCode;
  if (filters.overallJudgmentCode !== null) query.overallJudgmentCode = filters.overallJudgmentCode;

  return query;
};

export const toSearchParams = (
  filters: QueueFilters,
  page: number = FIRST_PAGE,
): URLSearchParams => {
  const params = new URLSearchParams();

  if (filters.itemId !== null) params.set(URL_KEYS.itemId, String(filters.itemId));
  if (filters.keyword !== '') params.set(URL_KEYS.keyword, filters.keyword);
  if (!filters.pendingOnly) params.set(URL_KEYS.pendingOnly, PENDING_ONLY_OFF);
  if (filters.statusCode !== null) params.set(URL_KEYS.status, filters.statusCode);
  if (filters.overallJudgmentCode !== null) {
    params.set(URL_KEYS.judgment, filters.overallJudgmentCode);
  }
  if (page !== FIRST_PAGE) params.set(URL_KEYS.page, String(page));

  return params;
};

export const toPageParams = (params: URLSearchParams, page: number): URLSearchParams => {
  const next = new URLSearchParams(params);

  if (page === FIRST_PAGE) next.delete(URL_KEYS.page);
  else next.set(URL_KEYS.page, String(page));

  return next;
};

export const toPageSizeParams = (params: URLSearchParams, size: ListPageSize): URLSearchParams => {
  const next = new URLSearchParams(params);

  next.delete(URL_KEYS.page);
  if (size === PAGE_SIZE) next.delete(URL_KEYS.size);
  else next.set(URL_KEYS.size, String(size));

  return next;
};
