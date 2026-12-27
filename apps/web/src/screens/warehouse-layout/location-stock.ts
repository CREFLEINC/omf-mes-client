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

export const withStockedAncestors = (
  stockedLocationIds: readonly number[],
  locations: readonly LocationView[],
): ReadonlySet<number> => {
  const parentOf = new Map<number, number | null>(
    locations.map((location) => [location.locationId, location.parentLocationId ?? null]),
  );
  const stocked = new Set<number>();

  for (const locationId of stockedLocationIds) {
    let current: number | null = locationId;
    while (current !== null && !stocked.has(current)) {
      stocked.add(current);
      current = parentOf.get(current) ?? null;
    }
  }

  return stocked;
};

export const toLocationStockRows = (
  balances: readonly StockBalance[],
  locations: readonly LocationView[],
): LocationStockRow[] => {
  const known = new Map(locations.map((location) => [location.locationId, location]));

  return balances.flatMap((balance, index) => {
    const locationId = balance.locationId;

    if (locationId === null || locationId === undefined) return [];

    const location = known.get(locationId);
    const locationCode = balance.locationCode ?? location?.locationCode ?? String(locationId);

    return [
      {
        key: `${String(locationId)}-${String(index)}`,
        locationId,
        locationCode,
        locationLabel: locationOptionLabel({
          locationCode,
          aliasName: location?.aliasName ?? null,
        }),
        itemCode: balance.itemCode ?? '',
        itemName: balance.itemName ?? '',
        lotNo: balance.lotNo ?? null,
        onHandQty: balance.onHandQty,
        uomId: balance.uomId,
        qualityStatusCode: balance.qualityStatusCode ?? null,
      },
    ];
  });
};
