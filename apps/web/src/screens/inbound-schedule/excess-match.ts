import type { UnallocatedLine } from './excess-types';
import { exactQty } from './qty';
import type { InboundScheduleLine } from './types';

export const roomOf = (line: InboundScheduleLine): number =>
  exactQty((to) => to(line.orderedQty) + to(line.toleranceOverQty) - to(line.receivedQty));

export const canTakeExcess = (line: InboundScheduleLine, excess: UnallocatedLine): boolean =>
  line.cancelledAt === null &&
  line.receiptStatusCode !== 'CANCELLED' &&
  excess.plantId === line.plantId &&
  excess.supplierId === line.supplierId &&
  excess.itemId === line.itemId &&
  excess.uomId === line.uomId &&
  roomOf(line) >= excess.unallocatedQty;

const NONE: readonly UnallocatedLine[] = [];

export const excessesByLine = (
  lines: readonly InboundScheduleLine[],
  excesses: readonly UnallocatedLine[],
): Map<number, readonly UnallocatedLine[]> => {
  const result = new Map<number, readonly UnallocatedLine[]>();

  for (const line of lines) {
    const linkable = excesses.filter((excess) => canTakeExcess(line, excess));
    if (linkable.length > 0) result.set(line.purchaseOrderLineId, linkable);
  }

  return result;
};

export const lineExcessesOf = (
  map: ReadonlyMap<number, readonly UnallocatedLine[]>,
  purchaseOrderLineId: number,
): readonly UnallocatedLine[] => map.get(purchaseOrderLineId) ?? NONE;
