import { messages } from '@omf-mes/i18n';

import type { PeriodInput } from './period';
import { isStageGroup } from './stage';
import type {
  InboundStageGroup,
  OrderSort,
  OrderSortKey,
  PurchaseOrderSummaryQuery,
} from './types';

const t = messages.inboundSchedule;

export interface ScheduleFilters {
  supplier: string;
  plant: string;
  item: string;
  q: string;
  openOnly: boolean;
  overdueOnly: boolean;
  stage: InboundStageGroup | '';
  sort: OrderSort | null;
}

export const DEFAULT_FILTERS: ScheduleFilters = {
  supplier: '',
  plant: '',
  item: '',
  q: '',
  openOnly: true,
  overdueOnly: false,
  stage: '',
  sort: null,
};

const URL_KEYS = {
  supplier: 'supplier',
  plant: 'plant',
  item: 'item',
  q: 'q',
  openOnly: 'open',
  overdueOnly: 'overdue',
  stage: 'stage',
  sort: 'sort',
  sortDirection: 'dir',
  page: 'page',
  size: 'size',
} as const;

const ORDER_SORT_KEYS: readonly OrderSortKey[] = [
  'overdue',
  'expectedReceiptDate',
  'purchaseOrderNo',
  'inboundStage',
  'supplierName',
  'openLineCount',
  'orderDate',
];

const isOrderSortKey = (value: string): value is OrderSortKey =>
  (ORDER_SORT_KEYS as readonly string[]).includes(value);

const readOrderSort = (params: URLSearchParams): OrderSort | null => {
  const key = params.get(URL_KEYS.sort) ?? '';

  if (!isOrderSortKey(key)) return null;

  return {
    key,
    direction: params.get(URL_KEYS.sortDirection) === 'desc' ? 'descending' : 'ascending',
  };
};

const OPEN_ONLY_OFF = '0';
const OVERDUE_ONLY_ON = '1';

const POSITIVE_INTEGER = /^\d+$/;

const readNumberFilter = (raw: string): string =>
  POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? raw : '';

const normalizeQuery = (raw: string): string => raw.trim();

export const readFilters = (params: URLSearchParams): ScheduleFilters => ({
  supplier: readNumberFilter(params.get(URL_KEYS.supplier) ?? ''),
  plant: readNumberFilter(params.get(URL_KEYS.plant) ?? ''),
  item: readNumberFilter(params.get(URL_KEYS.item) ?? ''),
  q: params.get(URL_KEYS.q) ?? '',
  openOnly: params.get(URL_KEYS.openOnly) !== OPEN_ONLY_OFF,
  overdueOnly: params.get(URL_KEYS.overdueOnly) === OVERDUE_ONLY_ON,
  stage: isStageGroup(params.get(URL_KEYS.stage) ?? '')
    ? (params.get(URL_KEYS.stage) as InboundStageGroup)
    : '',
  sort: readOrderSort(params),
});

export const readPage = (params: URLSearchParams): number => {
  const raw = params.get(URL_KEYS.page) ?? '';

  return POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : 1;
};

export const LIST_PAGE_SIZE = 100;

export const LIST_PAGE_SIZES = [10, 20, 50, LIST_PAGE_SIZE] as const;
export type ListPageSize = (typeof LIST_PAGE_SIZES)[number];

export const readPageSize = (params: URLSearchParams): ListPageSize =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get(URL_KEYS.size)) ?? LIST_PAGE_SIZE;

export const toSearchParams = (
  period: PeriodInput,
  filters: ScheduleFilters,
  page: number,
  fallback: PeriodInput,
  size: number = LIST_PAGE_SIZE,
): URLSearchParams => {
  const next = new URLSearchParams();

  if (period.from !== fallback.from) next.set('from', period.from);
  if (period.to !== fallback.to) next.set('to', period.to);

  const entries: [string, string][] = [
    [URL_KEYS.supplier, readNumberFilter(filters.supplier)],
    [URL_KEYS.plant, readNumberFilter(filters.plant)],
    [URL_KEYS.item, readNumberFilter(filters.item)],
    [URL_KEYS.q, normalizeQuery(filters.q)],
  ];

  for (const [key, value] of entries) {
    if (value !== '') next.set(key, value);
  }

  if (!filters.openOnly) next.set(URL_KEYS.openOnly, OPEN_ONLY_OFF);
  if (filters.overdueOnly) next.set(URL_KEYS.overdueOnly, OVERDUE_ONLY_ON);
  if (filters.stage !== '') next.set(URL_KEYS.stage, filters.stage);
  if (filters.sort !== null) {
    next.set(URL_KEYS.sort, filters.sort.key);
    next.set(URL_KEYS.sortDirection, filters.sort.direction === 'descending' ? 'desc' : 'asc');
  }
  if (page > 1) next.set(URL_KEYS.page, String(page));
  if (size !== LIST_PAGE_SIZE) next.set(URL_KEYS.size, String(size));

  return next;
};

export type ScheduleFilterQuery = Omit<
  PurchaseOrderSummaryQuery,
  'expectedReceiptDateFrom' | 'expectedReceiptDateTo' | 'page'
>;

export const toFilterQuery = (filters: ScheduleFilters): ScheduleFilterQuery => {
  const supplier = readNumberFilter(filters.supplier);
  const plant = readNumberFilter(filters.plant);
  const item = readNumberFilter(filters.item);
  const query = normalizeQuery(filters.q);

  return {
    ...(supplier === '' ? {} : { supplierId: Number(supplier) }),
    ...(plant === '' ? {} : { plantId: Number(plant) }),
    ...(item === '' ? {} : { itemId: Number(item) }),
    ...(query === '' ? {} : { q: query }),
    openOnly: filters.openOnly,
    ...(filters.overdueOnly ? { overdueOnly: true } : {}),
    ...(filters.stage === '' ? {} : { inboundStage: filters.stage }),
    ...(filters.sort === null
      ? {}
      : {
          sort: `${filters.sort.key},${filters.sort.direction === 'descending' ? 'desc' : 'asc'}`,
        }),
  };
};

export type ChipKey = 'item' | 'plant' | 'q' | 'overdueOnly' | 'openOnly';

export interface FilterChip {
  key: ChipKey;
  label: string;
  removeLabel: string;
}

export interface FilterChipNames {
  plant: string;
  item: string;
}

export const toFilterChips = (filters: ScheduleFilters, names: FilterChipNames): FilterChip[] => {
  const candidates: [FilterChip, boolean][] = [
    [
      { key: 'item', label: t.filters.chipItem(names.item), removeLabel: t.filters.chipRemoveItem },
      filters.item !== '',
    ],
    [
      {
        key: 'overdueOnly',
        label: t.filters.chipOverdue,
        removeLabel: t.filters.chipRemoveOverdue,
      },
      filters.overdueOnly,
    ],
    [
      {
        key: 'plant',
        label: t.filters.chipPlant(names.plant),
        removeLabel: t.filters.chipRemovePlant,
      },
      filters.plant !== '',
    ],
    [
      { key: 'q', label: t.filters.chipQ(filters.q), removeLabel: t.filters.chipRemoveQ },
      filters.q !== '',
    ],
    [
      {
        key: 'openOnly',
        label: t.filters.chipOpenOnlyOff,
        removeLabel: t.filters.chipRemoveOpenOnlyOff,
      },
      !filters.openOnly,
    ],
  ];

  return candidates.filter(([, isSet]) => isSet).map(([chip]) => chip);
};

export const clearFilter = (filters: ScheduleFilters, key: ChipKey): ScheduleFilters => {
  switch (key) {
    case 'overdueOnly':
      return { ...filters, overdueOnly: DEFAULT_FILTERS.overdueOnly };
    case 'openOnly':
      return { ...filters, openOnly: DEFAULT_FILTERS.openOnly };
    default:
      return { ...filters, [key]: '' };
  }
};
