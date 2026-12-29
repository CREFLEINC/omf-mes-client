import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationNameOrCode } from '../../patterns/location-label';

type Balance = components['schemas']['InventoryBalance'];

export type PlaceBalance = Pick<
  Balance,
  | 'lotId'
  | 'lotNo'
  | 'lotCreatedAt'
  | 'locationId'
  | 'locationCode'
  | 'locationName'
  | 'locationAliasName'
  | 'inventoryStatusCode'
  | 'availableQty'
  | 'reservedQty'
  | 'pickedQty'
>;

export interface PickStock {
  key: string;
  place: string;
  lotNo: string;
  qty: number;
}

export type PickPlaces =
  | { kind: 'none' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'ready'; stocks: PickStock[] };

const placeNameOf = (row: PlaceBalance): string =>
  row.locationCode === null || row.locationCode === undefined
    ? ''
    : locationNameOrCode({
        locationCode: row.locationCode,
        locationName: row.locationName,
        aliasName: row.locationAliasName,
      });

type LotPortion = components['schemas']['ShipmentRequestLot']['portions'][number];

export const portionPlaceOf = (portion: LotPortion): string | null => {
  if (portion.locationSystemRoleCode === 'PUTAWAY_STAGING')
    return messages.productPicking.lot.staging;
  if (portion.locationSystemRoleCode === 'WAREHOUSE_WHOLE')
    return messages.productPicking.lot.whole;

  return portion.locationCode === null || portion.locationCode === undefined
    ? null
    : locationNameOrCode({
        locationCode: portion.locationCode,
        aliasName: portion.locationAliasName,
      });
};

const oldestFirst = (left: PlaceBalance, right: PlaceBalance): number => {
  if (left.lotCreatedAt !== right.lotCreatedAt) {
    if (!left.lotCreatedAt) return 1;
    if (!right.lotCreatedAt) return -1;

    return left.lotCreatedAt.localeCompare(right.lotCreatedAt);
  }

  return (left.locationCode ?? '').localeCompare(right.locationCode ?? '', undefined, {
    numeric: true,
  });
};

export const pickStocksOf = (rows: readonly PlaceBalance[]): PickStock[] => {
  const heldLotIds = new Set(
    rows.filter((row) => row.reservedQty > 0 || row.pickedQty > 0).map((row) => row.lotId),
  );

  return rows
    .filter(
      (row) =>
        row.availableQty > 0 &&
        row.inventoryStatusCode !== 'IN_TRANSIT' &&
        row.lotId !== null &&
        row.lotId !== undefined &&
        !heldLotIds.has(row.lotId),
    )
    .sort(oldestFirst)
    .map((row) => ({
      key: `${String(row.lotId)}/${String(row.locationId ?? '')}`,
      place: placeNameOf(row),
      lotNo: row.lotNo ?? '',
      qty: row.availableQty,
    }));
};

export const placeNamesOf = (stocks: readonly PickStock[]): string[] => [
  ...new Set(stocks.map((stock) => stock.place).filter((place) => place !== '')),
];

export const firstPlaceOf = (places: PickPlaces): string | null =>
  places.kind === 'ready' ? (placeNamesOf(places.stocks)[0] ?? null) : null;
