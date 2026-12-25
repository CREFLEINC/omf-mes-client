import { messages } from '@omf-mes/i18n';

const t = messages.supplierReturn;

export interface ReceiptFilters {
  warehouse: string;
  from: string;
  to: string;
  receiptType: string;
  status: string;
  q: string;
}

export const DEFAULT_FILTERS: ReceiptFilters = {
  warehouse: '',
  from: '',
  to: '',
  receiptType: '',
  status: '',
  q: '',
};

const URL_KEYS = {
  warehouse: 'wh',
  from: 'from',
  to: 'to',
  receiptType: 'ty',
  status: 'st',
  q: 'q',
  page: 'page',
  size: 'size',
} as const;

export const SELECTION_KEYS = {
  goodsReceipt: 'gr',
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

export const readFilters = (params: URLSearchParams): ReceiptFilters => ({
  warehouse: readNumberFilter(params.get(URL_KEYS.warehouse) ?? ''),
  from: readDateFilter(params.get(URL_KEYS.from) ?? ''),
  to: readDateFilter(params.get(URL_KEYS.to) ?? ''),
  receiptType: normalizeText(params.get(URL_KEYS.receiptType) ?? ''),
  status: normalizeText(params.get(URL_KEYS.status) ?? ''),
  q: params.get(URL_KEYS.q) ?? '',
});

export const PAGE_SIZE = 100;

export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.size)) ?? PAGE_SIZE;

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(URL_KEYS.page) ?? '';

  return readNumberFilter(raw) === '' ? 1 : Number(raw);
};

export const readSelectedReceiptId = (params: URLSearchParams): number | null => {
  const raw = readNumberFilter(params.get(SELECTION_KEYS.goodsReceipt) ?? '');

  return raw === '' ? null : Number(raw);
};

export const toSearchParams = (
  filters: ReceiptFilters,
  page: number,
  size: number = PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [URL_KEYS.warehouse, readNumberFilter(filters.warehouse)],
    [URL_KEYS.from, readDateFilter(filters.from)],
    [URL_KEYS.to, readDateFilter(filters.to)],
    [URL_KEYS.receiptType, normalizeText(filters.receiptType)],
    [URL_KEYS.status, normalizeText(filters.status)],
    [URL_KEYS.q, normalizeText(filters.q)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== PAGE_SIZE) next.set(URL_KEYS.size, String(size));

  return next;
};

export interface ReceiptFilterQuery {
  warehouseId?: number;
  receiptDateFrom?: string;
  receiptDateTo?: string;
  receiptTypeCode?: string;
  statusCode?: string;
  q?: string;
}

export const toFilterQuery = (filters: ReceiptFilters): ReceiptFilterQuery => {
  const warehouse = readNumberFilter(filters.warehouse);
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);
  const receiptType = normalizeText(filters.receiptType);
  const status = normalizeText(filters.status);
  const query = normalizeText(filters.q);

  return {
    ...(warehouse === '' ? {} : { warehouseId: Number(warehouse) }),
    ...(from === '' ? {} : { receiptDateFrom: from }),
    ...(to === '' ? {} : { receiptDateTo: to }),
    ...(receiptType === '' ? {} : { receiptTypeCode: receiptType }),
    ...(status === '' ? {} : { statusCode: status }),
    ...(query === '' ? {} : { q: query }),
  };
};

export type ChipFilterKey = 'warehouse' | 'period' | 'receiptType' | 'status' | 'q';

export type RemovableChipKey = Exclude<ChipFilterKey, 'period'>;

export type FilterChip =
  | { key: 'period'; label: string; removeLabel: null }
  | { key: RemovableChipKey; label: string; removeLabel: string };

export interface FilterChipNames {
  warehouse: string;
  receiptTypeName?: (code: string) => string;
  statusName?: (code: string) => string;
}

const periodLabel = (from: string, to: string): string => {
  if (from !== '' && to !== '') return t.filters.chipPeriodBoth(from, to);

  return from !== '' ? t.filters.chipPeriodFrom(from) : t.filters.chipPeriodTo(to);
};

export const toFilterChips = (filters: ReceiptFilters, names: FilterChipNames): FilterChip[] => {
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);
  const receiptType = normalizeText(filters.receiptType);
  const status = normalizeText(filters.status);
  const query = normalizeText(filters.q);

  const candidates: [FilterChip, string][] = [
    [
      {
        key: 'warehouse',
        label: t.filters.chipWarehouse(names.warehouse),
        removeLabel: t.filters.chipRemoveWarehouse,
      },
      readNumberFilter(filters.warehouse),
    ],
    [{ key: 'period', label: periodLabel(from, to), removeLabel: null }, from === '' ? to : from],
    [
      {
        key: 'receiptType',
        label: t.filters.chipReceiptType(names.receiptTypeName?.(receiptType) ?? receiptType),
        removeLabel: t.filters.chipRemoveReceiptType,
      },
      receiptType,
    ],
    [
      {
        key: 'status',
        label: t.filters.chipStatus(names.statusName?.(status) ?? status),
        removeLabel: t.filters.chipRemoveStatus,
      },
      status,
    ],
    [{ key: 'q', label: t.filters.chipQ(query), removeLabel: t.filters.chipRemoveQ }, query],
  ];

  return candidates.filter(([, value]) => value !== '').map(([chip]) => chip);
};

export const clearFilter = (filters: ReceiptFilters, key: RemovableChipKey): ReceiptFilters => ({
  ...filters,
  [key]: '',
});
