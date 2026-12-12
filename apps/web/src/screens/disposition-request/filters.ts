import type { paths } from '@omf-mes/api-client';

import { isSourceCode, isStage, type SourceCode, type Stage } from './codes';

export interface TargetFilters {
  warehouseId: string;
  sourceCode: string;
  stage: string;
  q: string;
}

export const EMPTY_FILTERS: TargetFilters = { warehouseId: '', sourceCode: '', stage: '', q: '' };

type CandidateQueryParams = NonNullable<
  paths['/quality/disposition-candidates']['get']['parameters']['query']
>;
type NonconformanceQueryParams = NonNullable<
  paths['/quality/nonconformances']['get']['parameters']['query']
>;

export interface CandidateListQuery {
  sourceCode?: CandidateQueryParams['sourceCode'];
  withoutNonconformanceOnly?: true;
  warehouseId?: number;
  q?: string;
  page?: number;
  size?: number;
}

export interface NonconformanceListQuery {
  statusCode: string;
  sourceCode?: NonconformanceQueryParams['sourceCode'];
  warehouseId?: number;
  page?: number;
  size?: number;
}

export type ListQuery =
  | { source: 'candidates'; query: CandidateListQuery }
  | { source: 'nonconformances'; query: NonconformanceListQuery };

const KEYS = {
  warehouseId: 'wh',
  sourceCode: 'src',
  stage: 'st',
  q: 'q',
  page: 'page',
  size: 'size',
  lot: 'lot',
  nonconformanceId: 'nonconformanceId',
} as const;

export const DISPOSITION_REQUEST_SCREEN_PATH = '/shipment/disposition-requests';

const POSITIVE_INTEGER = /^\d+$/;

const isIdentifier = (raw: string): boolean => {
  const parsed = Number(raw);
  return POSITIVE_INTEGER.test(raw) && Number.isSafeInteger(parsed) && parsed >= 1;
};

const identifierOf = (raw: string | null): string => {
  const value = raw?.trim() ?? '';
  return isIdentifier(value) ? value : '';
};

const keywordOf = (raw: string | null): string => raw?.trim() ?? '';

export const readFilters = (params: URLSearchParams): TargetFilters => {
  const sourceCode = params.get(KEYS.sourceCode)?.trim() ?? '';
  const stage = params.get(KEYS.stage)?.trim() ?? '';

  return {
    warehouseId: identifierOf(params.get(KEYS.warehouseId)),
    sourceCode: isSourceCode(sourceCode) ? sourceCode : '',
    stage: isStage(stage) ? stage : '',
    q: keywordOf(params.get(KEYS.q)),
  };
};

export const PAGE_SIZE = 50;

export const LIST_PAGE_SIZES = [10, 20, 50] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(KEYS.size)) ?? PAGE_SIZE;

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(KEYS.page) ?? '';
  return isIdentifier(raw) ? Number(raw) : 1;
};

export interface Selection {
  lotId: number | null;
  nonconformanceId: number | null;
}

export const NO_SELECTION: Selection = { lotId: null, nonconformanceId: null };

export const readSelection = (params: URLSearchParams): Selection => {
  const lot = identifierOf(params.get(KEYS.lot));
  const nonconformance = identifierOf(params.get(KEYS.nonconformanceId));

  return {
    lotId: lot === '' ? null : Number(lot),
    nonconformanceId: nonconformance === '' ? null : Number(nonconformance),
  };
};

export const hasSelection = (selection: Selection): boolean =>
  selection.lotId !== null || selection.nonconformanceId !== null;

const replace = (params: URLSearchParams, key: string, value: string): void => {
  if (value === '') params.delete(key);
  else params.set(key, value);
};

export const toAppliedSearchParams = (
  current: URLSearchParams,
  filters: TargetFilters,
  page: number,
  size?: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);

  replace(next, KEYS.warehouseId, identifierOf(filters.warehouseId));
  replace(next, KEYS.sourceCode, isSourceCode(filters.sourceCode) ? filters.sourceCode : '');
  replace(next, KEYS.stage, isStage(filters.stage) ? filters.stage : '');
  replace(next, KEYS.q, keywordOf(filters.q));
  replace(next, KEYS.page, page > 1 ? String(page) : '');
  if (size !== undefined) replace(next, KEYS.size, size === PAGE_SIZE ? '' : String(size));
  next.delete(KEYS.lot);
  next.delete(KEYS.nonconformanceId);

  return next;
};

export const withSelection = (current: URLSearchParams, selection: Selection): URLSearchParams => {
  const next = new URLSearchParams(current);
  replace(next, KEYS.lot, selection.lotId === null ? '' : String(selection.lotId));
  replace(
    next,
    KEYS.nonconformanceId,
    selection.nonconformanceId === null ? '' : String(selection.nonconformanceId),
  );
  return next;
};

export const toListQuery = (
  filters: TargetFilters,
  page: number,
  size: number = PAGE_SIZE,
): ListQuery => {
  const warehouseId =
    filters.warehouseId === '' ? {} : { warehouseId: Number(filters.warehouseId) };
  const sourceCode: { sourceCode?: SourceCode } = isSourceCode(filters.sourceCode)
    ? { sourceCode: filters.sourceCode }
    : {};
  const pageQuery = { ...(page > 1 ? { page } : {}), ...(size === PAGE_SIZE ? {} : { size }) };
  const stage: Stage | '' = isStage(filters.stage) ? filters.stage : '';

  if (stage === '' || stage === 'NONE') {
    return {
      source: 'candidates',
      query: {
        ...sourceCode,
        ...(stage === 'NONE' ? { withoutNonconformanceOnly: true as const } : {}),
        ...warehouseId,
        ...(filters.q === '' ? {} : { q: filters.q }),
        ...pageQuery,
      },
    };
  }

  return {
    source: 'nonconformances',
    query: { statusCode: stage, ...sourceCode, ...warehouseId, ...pageQuery },
  };
};

export const isPeriodContractBlocked = (query: ListQuery): boolean =>
  query.source === 'nonconformances';
