import type { paths } from '@omf-mes/api-client';

export const RETURN_RECEIPT_SCREEN_PATH = '/shipment/return-receipts';

export interface SearchFilters {
  customerId: string;
  from: string;
  to: string;
  q: string;
}

export type ShipmentListQuery = NonNullable<
  paths['/logistics/shipments']['get']['parameters']['query']
>;

const KEYS = {
  customer: 'cust',
  from: 'from',
  to: 'to',
  q: 'q',
  page: 'page',
  size: 'size',
  shipment: 'shipment',
  mode: 'mode',
} as const;

const DIRECT_MODE = 'direct';

const pad = (value: number): string => String(value).padStart(2, '0');

export const toDateString = (date: Date): string =>
  `${String(date.getFullYear())}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export const isDate = (value: string): boolean => {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  if (year === undefined || month === undefined || day === undefined) return false;
  const date = new Date(year, month - 1, day);

  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
};

export const defaultPeriod = (today: Date): { from: string; to: string } => {
  const from = new Date(today.getFullYear(), today.getMonth() - 1, today.getDate());
  return { from: toDateString(from), to: toDateString(today) };
};

const isId = (value: string): boolean => /^\d+$/.test(value);

export const readFilters = (params: URLSearchParams, today: Date): SearchFilters => {
  const from = params.get(KEYS.from) ?? '';
  const to = params.get(KEYS.to) ?? '';
  const period = from === '' && to === '' ? defaultPeriod(today) : { from, to };
  const customer = params.get(KEYS.customer) ?? '';

  return {
    customerId: isId(customer) ? customer : '',
    from: period.from,
    to: period.to,
    q: params.get(KEYS.q) ?? '',
  };
};

export const isUsable = (filters: SearchFilters): boolean =>
  isDate(filters.from) && isDate(filters.to) && filters.from <= filters.to;

export const PAGE_SIZE = 50;

export const LIST_PAGE_SIZES = [10, 20, 50] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(KEYS.size)) ?? PAGE_SIZE;

export const readPage = (params: URLSearchParams): number => {
  const value = Number(params.get(KEYS.page) ?? '1');
  return Number.isInteger(value) && value >= 1 ? value : 1;
};

export const toListQuery = (
  filters: SearchFilters,
  page: number,
  size: number = PAGE_SIZE,
): ShipmentListQuery | null => {
  if (!isUsable(filters)) return null;

  return {
    shipDateFrom: filters.from,
    shipDateTo: filters.to,
    ...(filters.customerId === '' ? {} : { customerId: Number(filters.customerId) }),
    ...(filters.q.trim() === '' ? {} : { q: filters.q.trim() }),
    ...(page > 1 ? { page } : {}),
    ...(size === PAGE_SIZE ? {} : { size }),
  };
};

export type Selection =
  { kind: 'none' } | { kind: 'shipment'; shipmentId: number } | { kind: 'direct' };

export const readSelection = (params: URLSearchParams): Selection => {
  if (params.get(KEYS.mode) === DIRECT_MODE) return { kind: 'direct' };
  const shipment = params.get(KEYS.shipment) ?? '';
  return isId(shipment) ? { kind: 'shipment', shipmentId: Number(shipment) } : { kind: 'none' };
};

export const withSelection = (current: URLSearchParams, selection: Selection): URLSearchParams => {
  const next = new URLSearchParams(current);
  next.delete(KEYS.shipment);
  next.delete(KEYS.mode);
  if (selection.kind === 'shipment') next.set(KEYS.shipment, String(selection.shipmentId));
  if (selection.kind === 'direct') next.set(KEYS.mode, DIRECT_MODE);

  return next;
};

export const toAppliedSearchParams = (
  current: URLSearchParams,
  filters: SearchFilters,
  page: number,
  size?: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  const set = (key: string, value: string): void => {
    if (value === '') next.delete(key);
    else next.set(key, value);
  };
  set(KEYS.customer, filters.customerId);
  set(KEYS.from, filters.from);
  set(KEYS.to, filters.to);
  set(KEYS.q, filters.q.trim());
  set(KEYS.page, page > 1 ? String(page) : '');
  if (size !== undefined) set(KEYS.size, size === PAGE_SIZE ? '' : String(size));
  next.delete(KEYS.shipment);

  return next;
};
