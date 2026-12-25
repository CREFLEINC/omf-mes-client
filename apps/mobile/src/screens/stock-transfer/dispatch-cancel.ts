import type { StockTransferLine } from './transfer';

export interface SentLot {
  stockTransferLineId: number;
  lotNo: string;
  place: string;
  qty: number;
  uomId: number;
}

export interface SentItem {
  itemId: number;
  lots: SentLot[];
}

export const sentItemsOf = (
  lines: readonly StockTransferLine[],
  lotNoOf: (lotId: number) => string,
  placeOf: (locationId: number) => string,
): SentItem[] => {
  const items = new Map<number, SentLot[]>();

  for (const line of lines) {
    items.set(line.itemId, [
      ...(items.get(line.itemId) ?? []),
      {
        stockTransferLineId: line.stockTransferLineId,
        lotNo: lotNoOf(line.lotId),
        place: placeOf(line.fromLocationId),
        qty: line.shippedQty,
        uomId: line.uomId,
      },
    ]);
  }

  return [...items].map(([itemId, lots]) => ({
    itemId,
    lots: [...lots].sort(
      (a, b) => a.place.localeCompare(b.place) || a.lotNo.localeCompare(b.lotNo),
    ),
  }));
};
