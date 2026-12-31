import { locationNameOrCode } from '../../patterns/location-label';
import type { Balance } from './queries';

export interface PlaceStock {
  key: string;
  place: Balance;
  onHandQty: number;
}

export interface ItemStock {
  key: string;
  item: Balance;
  places: PlaceStock[];
}

const itemKeyOf = (row: Balance): string =>
  [row.itemId, row.ownershipTypeCode, row.ownerPartnerId ?? ''].join('/');

const byCode = (left: string | null | undefined, right: string | null | undefined): number =>
  (left ?? '').localeCompare(right ?? '', undefined, { numeric: true });

export const itemStocksOf = (
  items: readonly Balance[],
  placeRows: readonly Balance[],
): ItemStock[] => {
  const placesByItem = new Map<string, Map<string, PlaceStock>>();

  for (const row of placeRows) {
    const itemKey = itemKeyOf(row);
    const places = placesByItem.get(itemKey) ?? new Map<string, PlaceStock>();
    const key = String(row.locationId ?? '');
    const sum = (places.get(key)?.onHandQty ?? 0) + row.onHandQty;

    places.set(key, { key, place: row, onHandQty: Number(sum.toFixed(6)) });
    placesByItem.set(itemKey, places);
  }

  return [...items]
    .sort((left, right) => (left.itemCode ?? '').localeCompare(right.itemCode ?? ''))
    .map((item) => {
      const key = itemKeyOf(item);

      return {
        key,
        item,
        places: [...(placesByItem.get(key)?.values() ?? [])]
          .filter((each) => each.onHandQty !== 0)
          .sort((left, right) => byCode(left.place.locationCode, right.place.locationCode)),
      };
    });
};

export const placeNameOf = (row: Balance): string =>
  locationNameOrCode({
    locationCode: row.locationCode ?? '',
    locationName: row.locationName,
    aliasName: row.locationAliasName,
  });

export const matchesStock = ({ item, places }: ItemStock, query: string): boolean => {
  const needle = query.trim().toUpperCase();

  return [
    item.itemCode ?? '',
    item.itemName ?? '',
    ...places.map(({ place }) => placeNameOf(place)),
  ].some((text) => text.toUpperCase().includes(needle));
};

export const fitsPlaceColumn = (name: string): boolean =>
  /^[\x20-\x7e]{0,5}$/u.test(name) || name.length <= 3;

export interface PlaceGroup {
  key: string;
  place: Balance;
  rows: Balance[];
  onHandQty: number;
}

export const placeGroupsOf = (rows: readonly Balance[]): PlaceGroup[] => {
  const groups = new Map<string, PlaceGroup>();

  for (const row of rows) {
    const key = String(row.locationId ?? '');
    const group = groups.get(key) ?? { key, place: row, rows: [], onHandQty: 0 };

    group.rows.push(row);
    group.onHandQty = Number((group.onHandQty + row.onHandQty).toFixed(6));
    groups.set(key, group);
  }

  return [...groups.values()];
};
