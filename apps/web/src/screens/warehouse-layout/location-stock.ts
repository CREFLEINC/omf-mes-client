import type { components } from '@omf-mes/api-client';

import { locationOptionLabel } from '../../patterns/location-label';

import type { LocationView } from './types';

export type StockBalance = components['schemas']['InventoryBalance'];

export interface LocationStockRow {
  key: string;
  locationId: number;
  locationCode: string;
  locationLabel: string;
  itemCode: string;
  itemName: string;
  lotNo: string | null;
  onHandQty: number;
  uomId: number;
  qualityStatusCode: string | null;
}

export interface LocationStock {
  stockedLocationIds: ReadonlySet<number>;
  rowsFor: (locationId: number) => LocationStockRow[];
  truncated: boolean;
}

const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const buildLocationStock = (
  balances: readonly StockBalance[],
  locations: readonly LocationView[],
  truncated: boolean,
): LocationStock => {
  const parentOf = new Map<number, number | null>();
  const childrenOf = new Map<number, number[]>();
  const codeOf = new Map<number, string>();
  const aliasOf = new Map<number, string | null>();

  for (const location of locations) {
    const parent = location.parentLocationId ?? null;

    parentOf.set(location.locationId, parent);
    codeOf.set(location.locationId, location.locationCode);
    aliasOf.set(location.locationId, location.aliasName ?? null);
    if (parent !== null)
      childrenOf.set(parent, [...(childrenOf.get(parent) ?? []), location.locationId]);
  }

  const stocked = new Set<number>();
  const rows: LocationStockRow[] = [];

  balances.forEach((balance, index) => {
    const locationId = balance.locationId;

    if (locationId === null || locationId === undefined) return;

    const locationCode = balance.locationCode ?? codeOf.get(locationId) ?? String(locationId);
    rows.push({
      key: `${String(locationId)}-${String(index)}`,
      locationId,
      locationCode,
      locationLabel: locationOptionLabel({ locationCode, aliasName: aliasOf.get(locationId) }),
      itemCode: balance.itemCode ?? '',
      itemName: balance.itemName ?? '',
      lotNo: balance.lotNo ?? null,
      onHandQty: balance.onHandQty,
      uomId: balance.uomId,
      qualityStatusCode: balance.qualityStatusCode ?? null,
    });

    if (!(balance.onHandQty > 0)) return;

    let current: number | null = locationId;
    while (current !== null && !stocked.has(current)) {
      stocked.add(current);
      current = parentOf.get(current) ?? null;
    }
  });

  rows.sort(
    (a, b) =>
      compare(a.locationCode, b.locationCode) ||
      compare(a.itemCode, b.itemCode) ||
      compare(a.lotNo ?? '', b.lotNo ?? ''),
  );

  const rowsFor = (locationId: number): LocationStockRow[] => {
    const within = new Set<number>([locationId]);
    const queue = [locationId];

    for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
      for (const child of childrenOf.get(next) ?? []) {
        if (within.has(child)) continue;
        within.add(child);
        queue.push(child);
      }
    }

    return rows.filter((row) => within.has(row.locationId));
  };

  return { stockedLocationIds: stocked, rowsFor, truncated };
};
