import { findSelectableDocumentType, type DocumentTypeEntry } from './document-types';

export interface ProgressFilters {
  documentType: string;
  warehouseId: string;
  status: string;
  from: string;
  to: string;
  cancellableOnly: boolean;
  q: string;
}

export const DEFAULT_PROGRESS_FILTERS: ProgressFilters = {
  documentType: '',
  warehouseId: '',
  status: '',
  from: '',
  to: '',
  cancellableOnly: false,
  q: '',
};

const TYPES_WITHOUT_WAREHOUSE: readonly string[] = ['PURCHASE_ORDER', 'INBOUND_RECEIPT'];

export const hasWarehouse = (documentType: string): boolean =>
  !TYPES_WITHOUT_WAREHOUSE.includes(documentType);

const URL_KEYS = {
  documentType: 'ty',
  warehouseId: 'wh',
  status: 'st',
  from: 'from',
  to: 'to',
  cancellableOnly: 'conly',
  q: 'q',
  page: 'page',
} as const;

const POSITIVE_INTEGER = /^\d{1,15}$/;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export const readNumberFilter = (raw: string): string =>
  POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? raw : '';

export const readDateFilter = (raw: string): string => {
  const matched = DATE_PATTERN.exec(raw);

  if (matched === null) return '';

  const [, year, month, day] = matched;
  const at = new Date(`${String(year)}-${String(month)}-${String(day)}T00:00:00Z`);

  if (Number.isNaN(at.getTime())) return '';

  return at.toISOString().slice(0, 10) === raw ? raw : '';
};

export const normalizeText = (raw: string): string => raw.trim();

export const readFlagFilter = (raw: string): boolean => raw === '1';

export const readFilters = (params: URLSearchParams): ProgressFilters => ({
  documentType: normalizeText(params.get(URL_KEYS.documentType) ?? ''),
  warehouseId: readNumberFilter(params.get(URL_KEYS.warehouseId) ?? ''),
  status: normalizeText(params.get(URL_KEYS.status) ?? ''),
  from: readDateFilter(params.get(URL_KEYS.from) ?? ''),
  to: readDateFilter(params.get(URL_KEYS.to) ?? ''),
  cancellableOnly: readFlagFilter(params.get(URL_KEYS.cancellableOnly) ?? ''),
  q: params.get(URL_KEYS.q) ?? '',
});

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(URL_KEYS.page) ?? '';

  return readNumberFilter(raw) === '' ? 1 : Number(raw);
};

export const toSearchParams = (filters: ProgressFilters, page: number): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [URL_KEYS.documentType, normalizeText(filters.documentType)],
    [URL_KEYS.warehouseId, readNumberFilter(filters.warehouseId)],
    [URL_KEYS.status, normalizeText(filters.status)],
    [URL_KEYS.from, readDateFilter(filters.from)],
    [URL_KEYS.to, readDateFilter(filters.to)],
    [URL_KEYS.q, normalizeText(filters.q)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (filters.cancellableOnly) next.set(URL_KEYS.cancellableOnly, '1');
  if (page > 1) next.set(URL_KEYS.page, String(page));

  return next;
};

export interface DocumentProgressListQuery {
  documentTypeCode: DocumentTypeEntry['code'];
  warehouseId?: number;
  statusCode?: string;
  documentDateFrom?: string;
  documentDateTo?: string;
  cancellableOnly: boolean;
  q?: string;
  page?: number;
  size?: number;
}

export const toListQuery = (
  filters: ProgressFilters,
  entries: readonly DocumentTypeEntry[],
  page: number,
): DocumentProgressListQuery | null => {
  const selected = findSelectableDocumentType(normalizeText(filters.documentType), entries);

  if (selected === null) return null;

  const warehouseId = hasWarehouse(selected.code) ? readNumberFilter(filters.warehouseId) : '';
  const status = normalizeText(filters.status);
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);
  const query = normalizeText(filters.q);

  return {
    documentTypeCode: selected.code,
    ...(warehouseId === '' ? {} : { warehouseId: Number(warehouseId) }),
    ...(status === '' ? {} : { statusCode: status }),
    ...(from === '' ? {} : { documentDateFrom: from }),
    ...(to === '' ? {} : { documentDateTo: to }),
    cancellableOnly: filters.cancellableOnly,
    ...(query === '' ? {} : { q: query }),
    ...(page > 1 ? { page } : {}),
  };
};
