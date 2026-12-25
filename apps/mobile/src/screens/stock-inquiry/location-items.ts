import type { Balance } from './queries';

export interface LocationItem {
  itemId: number;
  itemCode: string;
  itemName: string;
  uomId: number;
  lotCount: number;
  onHandQty: number;
  rows: Balance[];
}

export const locationItemsOf = (rows: readonly Balance[]): LocationItem[] => {
  const byItem = new Map<number, Balance[]>();

  for (const row of rows) {
    if (row.onHandQty === 0) continue;
    const kept = byItem.get(row.itemId);

    if (kept === undefined) byItem.set(row.itemId, [row]);
    else kept.push(row);
  }

  return [...byItem]
    .map(([itemId, kept]) => ({
      itemId,
      itemCode: kept[0]?.itemCode ?? '',
      itemName: kept[0]?.itemName ?? '',
      uomId: kept[0]?.uomId ?? 0,
      lotCount: new Set(kept.flatMap(({ lotId }) => (lotId == null ? [] : [lotId]))).size,
      onHandQty: Number(kept.reduce((sum, row) => sum + row.onHandQty, 0).toFixed(6)),
      rows: kept,
    }))
    .sort((left, right) =>
      left.itemCode.localeCompare(right.itemCode, undefined, { numeric: true }),
    );
};

export const bracketPartsOf = (itemName: string): string[] =>
  itemName.split(/(【[^】]*】)/u).filter((part) => part !== '');
