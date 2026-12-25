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
