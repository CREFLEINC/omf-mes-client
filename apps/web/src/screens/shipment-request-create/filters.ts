import type { AssignmentMode } from './types';

export interface SourceFilters {
  customer: string;
  orderDateFrom: string;
  orderDateTo: string;
  unassignedOnly: boolean;
  includeCancelled: boolean;
}

export const EMPTY_FILTERS: SourceFilters = {
  customer: '',
  orderDateFrom: '',
  orderDateTo: '',
  unassignedOnly: false,
  includeCancelled: false,
};

const URL_KEYS = {
  customer: 'customer',
  orderDateFrom: 'from',
  orderDateTo: 'to',
  unassignedOnly: 'unassigned',
  includeCancelled: 'cancelled',
} as const satisfies Record<keyof SourceFilters, string>;

const PAGE_KEY = 'page';

export const TARGET_KEYS = {
  salesOrder: 'so',
  mode: 'mode',
} as const;

const POSITIVE_INTEGER = /^[1-9]\d*$/;

const readNumberFilter = (raw: string): string => (POSITIVE_INTEGER.test(raw) ? raw : '');

export const readFilters = (params: URLSearchParams): SourceFilters => ({
  customer: readNumberFilter(params.get(URL_KEYS.customer) ?? ''),
  orderDateFrom: params.get(URL_KEYS.orderDateFrom) ?? '',
  orderDateTo: params.get(URL_KEYS.orderDateTo) ?? '',
  unassignedOnly: params.get(URL_KEYS.unassignedOnly) === 'true',
  includeCancelled: params.get(URL_KEYS.includeCancelled) === 'true',
});

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(PAGE_KEY) ?? '';

  return POSITIVE_INTEGER.test(raw) ? Number(raw) : 1;
};

export type SourceTarget =
  | { kind: 'none' }
  | { kind: 'order'; salesOrderId: number; mode: 'fromOrder' }
  | { kind: 'standalone'; mode: 'standalone' };

export const readTarget = (params: URLSearchParams): SourceTarget => {
  const raw = params.get(TARGET_KEYS.salesOrder) ?? '';

  if (POSITIVE_INTEGER.test(raw)) {
    return { kind: 'order', salesOrderId: Number(raw), mode: 'fromOrder' };
  }

  if (params.get(TARGET_KEYS.mode) === 'new') return { kind: 'standalone', mode: 'standalone' };

  return { kind: 'none' };
};

export const targetModeOf = (target: SourceTarget): AssignmentMode | null =>
  target.kind === 'none' ? null : target.mode;

export const toSearchParams = (
  filters: SourceFilters,
  page: number,
  target: SourceTarget,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [URL_KEYS.customer, readNumberFilter(filters.customer)],
    [URL_KEYS.orderDateFrom, filters.orderDateFrom],
    [URL_KEYS.orderDateTo, filters.orderDateTo],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (filters.unassignedOnly) next.set(URL_KEYS.unassignedOnly, 'true');
  if (filters.includeCancelled) next.set(URL_KEYS.includeCancelled, 'true');
  if (page > 1) next.set(PAGE_KEY, String(page));

  if (target.kind === 'order') next.set(TARGET_KEYS.salesOrder, String(target.salesOrderId));
  if (target.kind === 'standalone') next.set(TARGET_KEYS.mode, 'new');

  return next;
};

export interface SourceFilterQuery {
  customerId?: number;
  orderDateFrom?: string;
  orderDateTo?: string;
  unassignedOnly?: boolean;
  excludeCancelled?: boolean;
}

export const toSourceFilterQuery = (filters: SourceFilters): SourceFilterQuery => {
  const customer = readNumberFilter(filters.customer);

  return {
    ...(customer === '' ? {} : { customerId: Number(customer) }),
    ...(filters.orderDateFrom === '' ? {} : { orderDateFrom: filters.orderDateFrom }),
    ...(filters.orderDateTo === '' ? {} : { orderDateTo: filters.orderDateTo }),
    ...(filters.unassignedOnly ? { unassignedOnly: true } : {}),
    ...(filters.includeCancelled ? {} : { excludeCancelled: true }),
  };
};

export interface FilterChip {
  key: 'customer' | 'period' | 'unassignedOnly';
  label: string;
  removeLabel: string;
}
