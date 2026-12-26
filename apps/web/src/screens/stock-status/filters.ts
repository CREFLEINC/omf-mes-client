import type { MaterialStockStatusCode, paths } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { STOCK_SCOPE_ITEM_TYPES } from '../../patterns/stock-scope';
import { EMPTY_PERIOD, isBusinessDate, type BusinessPeriod } from './business-period';
import type { TransactionRef } from './types';
import { DEFAULT_VIEW, type ViewAxis } from './view-axis';

const t = messages.stockStatus;

export interface BalanceFilters {
  warehouse: string;
  item: string;
  lot: string;
  location: string;
  qualityStatus: string;
  inventoryStatus: string;
  ownership: string;
  includeZero: boolean;
  pendingOnly: boolean;
  lotNo: string;
  inboundLotNo: string;
  plantWide: boolean;
  finishedItem: string;
  productionQty: string;
  keyword: string;
  stockStatus: MaterialStockStatusCode | '';
  itemType: string;
}

export const EMPTY_FILTERS: BalanceFilters = {
  warehouse: '',
  item: '',
  lot: '',
  location: '',
  qualityStatus: '',
  inventoryStatus: '',
  ownership: '',
  includeZero: false,
  pendingOnly: false,
  lotNo: '',
  inboundLotNo: '',
  plantWide: true,
  finishedItem: '',
  productionQty: '',
  keyword: '',
  stockStatus: '',
  itemType: '',
};

const URL_KEYS = {
  warehouse: 'wh',
  item: 'item',
  lot: 'lot',
  location: 'loc',
  qualityStatus: 'qs',
  inventoryStatus: 'is',
  ownership: 'own',
  includeZero: 'zero',
  pendingOnly: 'pending',
  lotNo: 'lno',
  inboundLotNo: 'ilno',
  finishedItem: 'fg',
  productionQty: 'qty',
  keyword: 'q',
  stockStatus: 'st',
  itemType: 'type',
} as const satisfies Record<Exclude<keyof BalanceFilters, 'plantWide'>, string>;

const VIEW_KEY = 'view';
const SORT_KEY = 'sort';
const PAGE_KEY = 'page';
const SIZE_KEY = 'size';

export const SELECTION_KEYS = {
  lot: 'sel',
  historyFrom: 'hfrom',
  historyTo: 'hto',
  historyPage: 'hpage',
  historySize: 'hsize',
  historySort: 'hsort',
  transaction: 'tx',
} as const;

const TRANSACTION_SEPARATOR = ':';

const POSITIVE_INTEGER = /^[1-9]\d*$/;

const STOCK_STATUSES: readonly MaterialStockStatusCode[] = [
  'NONE',
  'SHORT',
  'ENOUGH',
  'NOT_REQUIRED',
];
const FINISHED_ITEM_STATUSES: ReadonlySet<string> = new Set(['SHORT', 'NOT_REQUIRED']);

const readNumberFilter = (raw: string): string => (POSITIVE_INTEGER.test(raw) ? raw : '');

export const readFilters = (params: URLSearchParams): BalanceFilters => {
  const warehouse = readNumberFilter(params.get(URL_KEYS.warehouse) ?? '');

  return {
    warehouse,
    item: readNumberFilter(params.get(URL_KEYS.item) ?? ''),
    lot: readNumberFilter(params.get(URL_KEYS.lot) ?? ''),
    location: readNumberFilter(params.get(URL_KEYS.location) ?? ''),
    qualityStatus: params.get(URL_KEYS.qualityStatus) ?? '',
    inventoryStatus: params.get(URL_KEYS.inventoryStatus) ?? '',
    ownership: params.get(URL_KEYS.ownership) ?? '',
    includeZero: params.get(URL_KEYS.includeZero) === 'true',
    pendingOnly: params.get(URL_KEYS.pendingOnly) === 'true',
    lotNo: (params.get(URL_KEYS.lotNo) ?? '').trim(),
    inboundLotNo: (params.get(URL_KEYS.inboundLotNo) ?? '').trim(),
    plantWide: warehouse === '',
    finishedItem: readNumberFilter(params.get(URL_KEYS.finishedItem) ?? ''),
    productionQty: readNumberFilter(params.get(URL_KEYS.productionQty) ?? ''),
    keyword: (params.get(URL_KEYS.keyword) ?? '').trim(),
    stockStatus: STOCK_STATUSES.find((status) => status === params.get(URL_KEYS.stockStatus)) ?? '',
    itemType:
      STOCK_SCOPE_ITEM_TYPES.material.find((type) => type === params.get(URL_KEYS.itemType)) ?? '',
  };
};

export const toSearchedFilters = (filters: BalanceFilters): BalanceFilters => ({
  ...filters,
  plantWide: readNumberFilter(filters.warehouse) === '',
  productionQty:
    filters.finishedItem === '' ? '' : readNumberFilter(filters.productionQty.trim()) || '1',
  keyword: filters.keyword.trim(),
});

export const resolveFilters = (filters: BalanceFilters): BalanceFilters => ({
  ...filters,
  location: filters.warehouse === '' ? '' : filters.location,
  lot: filters.item === '' ? '' : filters.lot,
  productionQty: filters.finishedItem === '' ? '' : filters.productionQty,
  stockStatus:
    filters.finishedItem === '' && FINISHED_ITEM_STATUSES.has(filters.stockStatus)
      ? ''
      : filters.stockStatus,
  itemType: filters.finishedItem === '' ? filters.itemType : '',
});

export const readViewParam = (params: URLSearchParams): string | null => params.get(VIEW_KEY);

export const readSortParam = (params: URLSearchParams): string | null => params.get(SORT_KEY);

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(PAGE_KEY) ?? '';

  return POSITIVE_INTEGER.test(raw) ? Number(raw) : 1;
};

export const PAGE_SIZE = 100;

export const LIST_PAGE_SIZES = [10, 20, 50, 100] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(SIZE_KEY)) ?? PAGE_SIZE;

export const COUNT_KEYS = {
  count: 'ct',
} as const;

export const readCountId = (params: URLSearchParams): number | null => {
  const raw = readNumberFilter(params.get(COUNT_KEYS.count) ?? '');

  return raw === '' ? null : Number(raw);
};

export const readSelectedLotId = (params: URLSearchParams): number | null => {
  const raw = params.get(SELECTION_KEYS.lot) ?? '';

  return POSITIVE_INTEGER.test(raw) ? Number(raw) : null;
};

export const readHistoryPeriod = (params: URLSearchParams): BusinessPeriod => ({
  from: params.get(SELECTION_KEYS.historyFrom) ?? EMPTY_PERIOD.from,
  to: params.get(SELECTION_KEYS.historyTo) ?? EMPTY_PERIOD.to,
});

export const readHistoryPage = (params: URLSearchParams): number => {
  const raw = params.get(SELECTION_KEYS.historyPage) ?? '';

  return POSITIVE_INTEGER.test(raw) ? Number(raw) : 1;
};

export const readHistoryPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(SELECTION_KEYS.historySize)) ??
  PAGE_SIZE;

export const readSelectedTransaction = (params: URLSearchParams): TransactionRef | null => {
  const raw = params.get(SELECTION_KEYS.transaction) ?? '';
  const separator = raw.indexOf(TRANSACTION_SEPARATOR);

  if (separator < 0) return null;

  const businessDate = raw.slice(0, separator);
  const transactionId = raw.slice(separator + 1);

  if (!isBusinessDate(businessDate)) return null;
  if (!POSITIVE_INTEGER.test(transactionId)) return null;

  return { businessDate, transactionId: Number(transactionId) };
};

export const toTransactionParam = (ref: TransactionRef): string =>
  `${ref.businessDate}${TRANSACTION_SEPARATOR}${String(ref.transactionId)}`;

export const toSearchParams = (
  view: ViewAxis,
  filters: BalanceFilters,
  sort: string | null,
  page: number,
  size: number = PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  const entries: [string, string][] = [
    [URL_KEYS.warehouse, readNumberFilter(filters.warehouse)],
    [URL_KEYS.item, readNumberFilter(filters.item)],
    [URL_KEYS.lot, readNumberFilter(filters.lot)],
    [URL_KEYS.location, readNumberFilter(filters.location)],
    [URL_KEYS.qualityStatus, filters.qualityStatus],
    [URL_KEYS.inventoryStatus, filters.inventoryStatus],
    [URL_KEYS.ownership, filters.ownership],
    [URL_KEYS.lotNo, filters.lotNo.trim()],
    [URL_KEYS.inboundLotNo, filters.inboundLotNo.trim()],
    [URL_KEYS.finishedItem, readNumberFilter(filters.finishedItem)],
    [URL_KEYS.productionQty, readNumberFilter(filters.productionQty)],
    [URL_KEYS.keyword, filters.keyword.trim()],
    [URL_KEYS.stockStatus, filters.stockStatus],
    [URL_KEYS.itemType, filters.itemType],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (filters.includeZero) next.set(URL_KEYS.includeZero, 'true');
  if (filters.pendingOnly) next.set(URL_KEYS.pendingOnly, 'true');
  if (view !== DEFAULT_VIEW) next.set(VIEW_KEY, view);
  if (sort !== null) next.set(SORT_KEY, sort);
  if (page > 1) next.set(PAGE_KEY, String(page));
  if (size !== PAGE_SIZE) next.set(SIZE_KEY, String(size));

  return next;
};

type BalanceQueryParams = NonNullable<paths['/inventory/balances']['get']['parameters']['query']>;

export interface BalanceFilterQuery {
  warehouseId?: number;
  itemId?: number;
  lotId?: number;
  locationId?: number;
  qualityStatusCode?: string;
  inventoryStatusCode?: BalanceQueryParams['inventoryStatusCode'];
  ownershipTypeCode?: string;
  includeZero?: true;
  actionPendingOnly?: true;
  lotNo?: string;
  inboundLotNo?: string;
}

export const toBalanceFilterQuery = (filters: BalanceFilters): BalanceFilterQuery => {
  const warehouse = readNumberFilter(filters.warehouse);
  const item = readNumberFilter(filters.item);
  const lot = readNumberFilter(filters.lot);
  const location = readNumberFilter(filters.location);
  const lotNo = filters.lotNo.trim();
  const inboundLotNo = filters.inboundLotNo.trim();

  return {
    ...(warehouse === '' ? {} : { warehouseId: Number(warehouse) }),
    ...(item === '' ? {} : { itemId: Number(item) }),
    ...(lot === '' ? {} : { lotId: Number(lot) }),
    ...(location === '' ? {} : { locationId: Number(location) }),
    ...(filters.qualityStatus === '' ? {} : { qualityStatusCode: filters.qualityStatus }),
    ...(filters.inventoryStatus === ''
      ? {}
      : {
          inventoryStatusCode: filters.inventoryStatus as BalanceQueryParams['inventoryStatusCode'],
        }),
    ...(filters.ownership === '' ? {} : { ownershipTypeCode: filters.ownership }),
    ...(filters.includeZero ? { includeZero: true as const } : {}),
    ...(filters.pendingOnly ? { actionPendingOnly: true as const } : {}),
    ...(lotNo === '' ? {} : { lotNo }),
    ...(inboundLotNo === '' ? {} : { inboundLotNo }),
  };
};

const BALANCE_ONLY_KEYS = [
  'item',
  'lot',
  'location',
  'qualityStatus',
  'inventoryStatus',
  'ownership',
  'lotNo',
  'inboundLotNo',
] as const satisfies readonly (keyof BalanceFilters)[];

export const hasBalanceOnlyFilter = (filters: BalanceFilters): boolean =>
  filters.pendingOnly || BALANCE_ONLY_KEYS.some((key) => filters[key] !== '');

export interface FilterChip {
  key: keyof BalanceFilters;
  label: string;
  removeLabel: string;
}

export interface FilterChipNames {
  warehouse: string;
  item: string;
  lot: string;
  location: string;
  qualityStatus?: string;
  inventoryStatus?: string;
  ownership?: string;
}

export const toFilterChips = (filters: BalanceFilters, names: FilterChipNames): FilterChip[] => {
  const candidates: FilterChip[] = [
    {
      key: 'warehouse',
      label: t.filters.chipWarehouse(names.warehouse),
      removeLabel: t.filters.chipRemoveWarehouse,
    },
    {
      key: 'item',
      label: t.filters.chipItem(names.item),
      removeLabel: t.filters.chipRemoveItem,
    },
    { key: 'lot', label: t.filters.chipLot(names.lot), removeLabel: t.filters.chipRemoveLot },
    {
      key: 'location',
      label: t.filters.chipLocation(names.location),
      removeLabel: t.filters.chipRemoveLocation,
    },
    {
      key: 'qualityStatus',
      label: t.filters.chipQualityStatus(names.qualityStatus ?? filters.qualityStatus),
      removeLabel: t.filters.chipRemoveQualityStatus,
    },
    {
      key: 'inventoryStatus',
      label: t.filters.chipInventoryStatus(names.inventoryStatus ?? filters.inventoryStatus),
      removeLabel: t.filters.chipRemoveInventoryStatus,
    },
    {
      key: 'ownership',
      label: t.filters.chipOwnership(names.ownership ?? filters.ownership),
      removeLabel: t.filters.chipRemoveOwnership,
    },
    {
      key: 'includeZero',
      label: t.filters.chipIncludeZero,
      removeLabel: t.filters.chipRemoveIncludeZero,
    },
    {
      key: 'pendingOnly',
      label: t.filters.chipPendingOnly,
      removeLabel: t.filters.chipRemovePendingOnly,
    },
    {
      key: 'lotNo',
      label: t.filters.chipLotNo(filters.lotNo),
      removeLabel: t.filters.chipRemoveLotNo,
    },
    {
      key: 'inboundLotNo',
      label: t.filters.chipInboundLotNo(filters.inboundLotNo),
      removeLabel: t.filters.chipRemoveInboundLotNo,
    },
  ];

  return candidates.filter((chip) => isFilterSet(filters, chip.key));
};

const isFilterSet = (filters: BalanceFilters, key: keyof BalanceFilters): boolean => {
  const value = filters[key];

  return typeof value === 'boolean' ? value : value !== '';
};
