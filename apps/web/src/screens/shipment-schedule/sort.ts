import type { SortState } from '@crefle/web-ui';

export const CONTRACT_SORT_KEYS = ['requestedShipDate', 'customerId', 'shipmentRequestNo'] as const;

export type SortKey = (typeof CONTRACT_SORT_KEYS)[number];

const isSortKey = (value: string): value is SortKey =>
  (CONTRACT_SORT_KEYS as readonly string[]).includes(value);

export const readSortKey = (raw: string | null): SortKey | null => {
  const value = raw ?? '';

  return isSortKey(value) ? value : null;
};

export const nextSortKey = (current: SortKey | null, next: SortState | null): SortKey | null => {
  if (next === null) return null;
  if (next.key === current) return null;

  return isSortKey(next.key) ? next.key : null;
};

export const toSortState = (key: SortKey | null): SortState | null =>
  key === null ? null : { key, direction: 'ascending' };

export interface SortQuery {
  sort?: SortKey;
}

export const toSortQuery = (key: SortKey | null): SortQuery => (key === null ? {} : { sort: key });
