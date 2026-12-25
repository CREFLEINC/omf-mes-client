import type { paths } from '@omf-mes/api-client';

type LotStatusListQuery = NonNullable<
  NonNullable<paths['/quality/lot-statuses']['get']>['parameters']['query']
>;

export type LotStatusSort = NonNullable<LotStatusListQuery['sort']>;
export const DEFAULT_LOT_SORT: LotStatusSort = 'latestTransitionDesc';

const LOT_STATUS_SORTS: readonly LotStatusSort[] = [
  'lotNoAsc',
  'lotNoDesc',
  'itemAsc',
  'itemDesc',
  'latestTransitionAsc',
  'latestTransitionDesc',
];

export const ALL_LOT_TYPES = 'ALL';

export const WIP_LOT_TYPE = 'WIP';

export interface LotFilters {
  lotType: string;
  q: string;
  item: string;
  status: string;
  warehouse: string;
  location: string;
  sort: LotStatusSort;
  inboundLot?: string;
  wipRemainingOnly?: boolean;
  changedFrom?: string;
  changedTo?: string;
}

export const isWipRemainingOnly = (filters: LotFilters): boolean =>
  filters.wipRemainingOnly !== false;

export const EMPTY_LOT_FILTERS: LotFilters = {
  lotType: '',
  q: '',
  item: '',
  status: '',
  warehouse: '',
  location: '',
  sort: DEFAULT_LOT_SORT,
  inboundLot: '',
  changedFrom: '',
  changedTo: '',
};

const URL_KEYS = {
  lotType: 'lotType',
  q: 'q',
  item: 'item',
  status: 'status',
  warehouse: 'warehouse',
  location: 'location',
  sort: 'sort',
  inboundLot: 'il',
  wipRemaining: 'wipRemaining',
  lotPage: 'page',
  lotPageSize: 'size',
  selectedLot: 'lot',
  changedFrom: 'changedFrom',
  changedTo: 'changedTo',
} as const;

const POSITIVE_INTEGER = /^\d+$/;
const FIRST_PAGE = 1;

const readPositiveIntegerString = (raw: string | null): string => {
  if (raw === null || !POSITIVE_INTEGER.test(raw)) return '';
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 ? raw : '';
};

const readPositiveInteger = (raw: string | null): number | null => {
  const value = readPositiveIntegerString(raw);
  return value === '' ? null : Number(value);
};

const readLotStatusSort = (raw: string | null): LotStatusSort =>
  LOT_STATUS_SORTS.find((sort) => sort === raw) ?? DEFAULT_LOT_SORT;

export interface InboundLotRef {
  inboundLotId: number;
  inboundLotNo: string;
}

export const toInboundLotParam = (ref: InboundLotRef): string =>
  `${String(ref.inboundLotId)}:${ref.inboundLotNo}`;

export const toInboundLotRef = (raw: string): InboundLotRef | null => {
  const separator = raw.indexOf(':');
  if (separator < 0) return null;
  const id = readPositiveInteger(raw.slice(0, separator));
  const no = raw.slice(separator + 1).trim();
  return id === null || no === '' ? null : { inboundLotId: id, inboundLotNo: no };
};

const readInboundLotParam = (raw: string | null): string => {
  const ref = toInboundLotRef(raw ?? '');
  return ref === null ? '' : toInboundLotParam(ref);
};

export const readLotFilters = (params: URLSearchParams): LotFilters => ({
  lotType: params.get(URL_KEYS.lotType) ?? '',
  q: params.get(URL_KEYS.q) ?? '',
  item: readPositiveIntegerString(params.get(URL_KEYS.item)),
  status: params.get(URL_KEYS.status) ?? '',
  warehouse: readPositiveIntegerString(params.get(URL_KEYS.warehouse)),
  location: readPositiveIntegerString(params.get(URL_KEYS.location)),
  sort: readLotStatusSort(params.get(URL_KEYS.sort)),
  inboundLot: readInboundLotParam(params.get(URL_KEYS.inboundLot)),
  ...(params.get(URL_KEYS.wipRemaining) === 'false' ? { wipRemainingOnly: false } : {}),
  changedFrom: (params.get(URL_KEYS.changedFrom) ?? '').trim(),
  changedTo: (params.get(URL_KEYS.changedTo) ?? '').trim(),
});

export const readLotPage = (params: URLSearchParams): number =>
  readPositiveInteger(params.get(URL_KEYS.lotPage)) ?? FIRST_PAGE;

export const LOT_PAGE_SIZES = [10, 20, 50, 100] as const;
export type LotPageSize = (typeof LOT_PAGE_SIZES)[number];
export const DEFAULT_LOT_PAGE_SIZE: LotPageSize = 100;
export const readLotPageSize = (params: URLSearchParams): LotPageSize =>
  LOT_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.lotPageSize)) ??
  DEFAULT_LOT_PAGE_SIZE;

export const withLotPageSize = (current: URLSearchParams, size: LotPageSize): URLSearchParams => {
  const next = new URLSearchParams(current);
  if (size === DEFAULT_LOT_PAGE_SIZE) next.delete(URL_KEYS.lotPageSize);
  else next.set(URL_KEYS.lotPageSize, String(size));
  next.delete(URL_KEYS.lotPage);
  return next;
};

export const readSelectedLotId = (params: URLSearchParams): number | null =>
  readPositiveInteger(params.get(URL_KEYS.selectedLot));

export const LOT_STATUS_SCREEN_PATH = '/quality/lot-status';
export const lotStatusEntryPath = (lotId: number): string =>
  `${LOT_STATUS_SCREEN_PATH}?${URL_KEYS.selectedLot}=${String(lotId)}`;

const setOrDelete = (params: URLSearchParams, key: string, value: string): void => {
  if (value === '') params.delete(key);
  else params.set(key, value);
};

const setPage = (params: URLSearchParams, key: string, page: number): void => {
  if (Number.isSafeInteger(page) && page > FIRST_PAGE) params.set(key, String(page));
  else params.delete(key);
};

export const toAppliedLotSearchParams = (
  current: URLSearchParams,
  filters: LotFilters,
  page: number,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  setOrDelete(next, URL_KEYS.lotType, filters.lotType);
  setOrDelete(next, URL_KEYS.q, filters.q);
  setOrDelete(next, URL_KEYS.item, filters.item);
  setOrDelete(next, URL_KEYS.status, filters.status);
  setOrDelete(next, URL_KEYS.warehouse, filters.warehouse);
  setOrDelete(next, URL_KEYS.location, filters.location);
  setOrDelete(next, URL_KEYS.inboundLot, readInboundLotParam(filters.inboundLot ?? null));
  setOrDelete(
    next,
    URL_KEYS.wipRemaining,
    filters.lotType === WIP_LOT_TYPE && !isWipRemainingOnly(filters) ? 'false' : '',
  );
  setOrDelete(next, URL_KEYS.changedFrom, (filters.changedFrom ?? '').trim());
  setOrDelete(next, URL_KEYS.changedTo, (filters.changedTo ?? '').trim());
  if (filters.sort === DEFAULT_LOT_SORT) next.delete(URL_KEYS.sort);
  else next.set(URL_KEYS.sort, filters.sort);
  setPage(next, URL_KEYS.lotPage, page);
  next.delete(URL_KEYS.selectedLot);
  return next;
};

export const withSelectedLot = (
  current: URLSearchParams,
  lotId: number | null,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  if (lotId !== null && Number.isSafeInteger(lotId) && lotId >= 1) {
    next.set(URL_KEYS.selectedLot, String(lotId));
  } else {
    next.delete(URL_KEYS.selectedLot);
  }
  return next;
};
