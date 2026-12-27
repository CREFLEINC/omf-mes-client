import type { SortState } from '@crefle/web-ui';
import type { MaterialStockSortColumn } from '@omf-mes/api-client';

import type { ViewAxis } from './view-axis';

export const CONTRACT_SORT_KEYS = [
  'itemCode',
  'lotNo',
  'locationCode',
  'onHandQty',
  'availableQty',
  'lastTransactionAt',
] as const;

export type SortColumn = (typeof CONTRACT_SORT_KEYS)[number];

export type SortKey = `${SortColumn},${'asc' | 'desc'}`;

const SORTABLE_KEYS: Record<ViewAxis, readonly SortColumn[]> = {
  item: ['itemCode', 'onHandQty', 'availableQty', 'lastTransactionAt'],
  lot: ['itemCode', 'lotNo', 'onHandQty', 'availableQty', 'lastTransactionAt'],
  location: ['locationCode', 'itemCode', 'onHandQty', 'availableQty', 'lastTransactionAt'],
};

export const sortableKeysOf = (view: ViewAxis): readonly SortColumn[] => SORTABLE_KEYS[view];

export const defaultSortKey = (view: ViewAxis): SortKey => {
  switch (view) {
    case 'item':
    case 'lot':
      return 'itemCode,asc';
    case 'location':
      return 'locationCode,asc';
  }
};

const isSortableIn = (value: string, view: ViewAxis): value is SortColumn =>
  (sortableKeysOf(view) as readonly string[]).includes(value);

export const readSortKey = (raw: string | null, view: ViewAxis): SortKey | null => {
  const [column = '', direction = 'asc', ...rest] = (raw ?? '').split(',');
  if (rest.length > 0 || (direction !== 'asc' && direction !== 'desc')) return null;

  return isSortableIn(column, view) ? `${column},${direction}` : null;
};

export const nextSortKey = (
  _current: SortKey | null,
  next: SortState | null,
  view: ViewAxis,
): SortKey | null => {
  if (next === null || !isSortableIn(next.key, view)) return null;

  return `${next.key},${next.direction === 'descending' ? 'desc' : 'asc'}`;
};

export type MaterialSortKey = `${MaterialStockSortColumn},${'asc' | 'desc'}`;

const MATERIAL_SORT_COLUMNS: readonly MaterialStockSortColumn[] = [
  'itemCode',
  'onHandQty',
  'availableQty',
  'afterRequestQty',
  'openPurchaseQty',
  'lastTransactionAt',
  'shortageQty',
  'producibleQty',
];

const REQUIRED_SORT_COLUMNS: readonly MaterialStockSortColumn[] = ['shortageQty', 'producibleQty'];

export const materialSortColumns = (
  hasFinishedItem: boolean,
): readonly MaterialStockSortColumn[] =>
  hasFinishedItem
    ? MATERIAL_SORT_COLUMNS
    : MATERIAL_SORT_COLUMNS.filter((column) => !REQUIRED_SORT_COLUMNS.includes(column));

export const readMaterialSortKey = (
  raw: string | null,
  hasFinishedItem: boolean,
): MaterialSortKey | null => {
  const [column = '', direction, ...rest] = (raw ?? '').split(',');
  if (rest.length > 0 || (direction !== 'asc' && direction !== 'desc')) return null;
  const known = materialSortColumns(hasFinishedItem).find((each) => each === column);

  return known === undefined ? null : `${known},${direction}`;
};

export const defaultMaterialSortKey = (
  hasFinishedItem: boolean,
  isBlind: boolean,
): MaterialSortKey | null => (hasFinishedItem || isBlind ? null : 'availableQty,desc');

export const nextMaterialSortKey = (
  next: SortState | null,
  hasFinishedItem: boolean,
): MaterialSortKey | null =>
  next === null
    ? null
    : readMaterialSortKey(
        `${next.key},${next.direction === 'descending' ? 'desc' : 'asc'}`,
        hasFinishedItem,
      );

export const toSortState = (
  key: SortKey | MaterialSortKey | HistorySortKey | null,
): SortState | null => {
  if (key === null) return null;
  const [column = '', direction] = key.split(',');

  return { key: column, direction: direction === 'desc' ? 'descending' : 'ascending' };
};

export interface SortQuery {
  sort?: SortKey;
}

export const toSortQuery = (key: SortKey | null): SortQuery => (key === null ? {} : { sort: key });

export const HISTORY_SORT_COLUMNS = ['occurredAt'] as const;
export type HistorySortColumn = (typeof HISTORY_SORT_COLUMNS)[number];
export type HistorySortKey = `${HistorySortColumn},${'asc' | 'desc'}`;

export const DEFAULT_HISTORY_SORT: HistorySortKey = 'occurredAt,desc';

const isHistoryColumn = (value: string): value is HistorySortColumn =>
  (HISTORY_SORT_COLUMNS as readonly string[]).includes(value);

export const readHistorySortKey = (raw: string | null): HistorySortKey => {
  const [column = '', direction = '', ...rest] = (raw ?? '').split(',');
  if (rest.length > 0 || !isHistoryColumn(column)) return DEFAULT_HISTORY_SORT;
  if (direction !== 'asc' && direction !== 'desc') return DEFAULT_HISTORY_SORT;

  return `${column},${direction}`;
};

export const nextHistorySortKey = (
  current: HistorySortKey,
  next: SortState | null,
): HistorySortKey => {
  if (next === null) return `${current.split(',')[0] as HistorySortColumn},asc`;
  if (!isHistoryColumn(next.key)) return current;

  return `${next.key},${next.direction === 'descending' ? 'desc' : 'asc'}`;
};
