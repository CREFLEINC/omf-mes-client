import type { ExcessRow } from './excess-types';
import { exactQty } from './qty';
import type { InboundScheduleLine } from './types';

export const roomOf = (line: InboundScheduleLine): number =>
  exactQty((to) => to(line.orderedQty) + to(line.toleranceOverQty) - to(line.receivedQty));

const sameUom = (line: InboundScheduleLine, excess: ExcessRow): boolean =>
  excess.uomId === null ? excess.uomCode === line.uomCode : excess.uomId === line.uomId;

export const canTakeExcess = (line: InboundScheduleLine, excess: ExcessRow): boolean =>
  line.cancelledAt === null &&
  line.receiptStatusCode !== 'CANCELLED' &&
  excess.plantId === line.plantId &&
  excess.supplierId === line.supplierId &&
  excess.itemId === line.itemId &&
  sameUom(line, excess) &&
  (excess.source === 'lot' ? roomOf(line) > 0 : roomOf(line) >= excess.unallocatedQty);

const NONE: readonly ExcessRow[] = [];

export const excessesByLine = (
  lines: readonly InboundScheduleLine[],
  excesses: readonly ExcessRow[],
): Map<number, readonly ExcessRow[]> => {
  const result = new Map<number, readonly ExcessRow[]>();

  for (const line of lines) {
    const linkable = excesses.filter((excess) => canTakeExcess(line, excess));
    if (linkable.length > 0) result.set(line.purchaseOrderLineId, linkable);
  }

  return result;
};

export const lineExcessesOf = (
  map: ReadonlyMap<number, readonly ExcessRow[]>,
  purchaseOrderLineId: number,
): readonly ExcessRow[] => map.get(purchaseOrderLineId) ?? NONE;
