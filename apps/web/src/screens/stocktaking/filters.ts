export interface CountFilters {
  warehouse: string;
  from: string;
  to: string;
  inProgressOnly: boolean;
}

export const DEFAULT_FILTERS: CountFilters = {
  warehouse: '',
  from: '',
  to: '',
  inProgressOnly: false,
};

const URL_KEYS = {
  warehouse: 'wh',
  from: 'from',
  to: 'to',
  inProgressOnly: 'prog',
  page: 'page',
  size: 'size',
} as const;

export const SELECTION_KEYS = {
  count: 'ct',
  location: 'loc',
} as const;

const ON = '1';

const POSITIVE_INTEGER = /^\d+$/;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const readNumberFilter = (raw: string): string =>
  POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? raw : '';

export const isCalendarDate = (raw: string): boolean => {
  const matched = DATE_PATTERN.exec(raw);

  if (matched === null) return false;

  const [, year, month, day] = matched;
  const at = new Date(`${String(year)}-${String(month)}-${String(day)}T00:00:00Z`);

  if (Number.isNaN(at.getTime())) return false;

  return at.toISOString().slice(0, 10) === raw;
};

const readDateFilter = (raw: string): string => (isCalendarDate(raw) ? raw : '');

export const readFilters = (params: URLSearchParams): CountFilters => ({
  warehouse: readNumberFilter(params.get(URL_KEYS.warehouse) ?? ''),
  from: readDateFilter(params.get(URL_KEYS.from) ?? ''),
  to: readDateFilter(params.get(URL_KEYS.to) ?? ''),
  inProgressOnly: params.get(URL_KEYS.inProgressOnly) === ON,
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

export const toSearchParams = (
  filters: CountFilters,
  page: number,
  size: number = PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [URL_KEYS.warehouse, readNumberFilter(filters.warehouse)],
    [URL_KEYS.from, readDateFilter(filters.from)],
    [URL_KEYS.to, readDateFilter(filters.to)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (filters.inProgressOnly) next.set(URL_KEYS.inProgressOnly, ON);

  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== PAGE_SIZE) next.set(URL_KEYS.size, String(size));

  return next;
};

export interface CountFilterQuery {
  warehouseId?: number;
  plannedDateFrom?: string;
  plannedDateTo?: string;
  inProgressOnly?: true;
}

export const toFilterQuery = (filters: CountFilters): CountFilterQuery => {
  const warehouse = readNumberFilter(filters.warehouse);
  const from = readDateFilter(filters.from);
  const to = readDateFilter(filters.to);

  return {
    ...(warehouse === '' ? {} : { warehouseId: Number(warehouse) }),
    ...(from === '' ? {} : { plannedDateFrom: from }),
    ...(to === '' ? {} : { plannedDateTo: to }),
    ...(filters.inProgressOnly ? { inProgressOnly: true as const } : {}),
  };
};
