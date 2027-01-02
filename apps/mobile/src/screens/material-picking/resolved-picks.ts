import type { RejectedRecord } from '../../patterns/outbox';
import { isPickOf } from './picking';

export interface RetriedPick {
  itemCode: string;
  lotId: number;
  lotNo: string;
}

const isSameLot = (body: unknown, { lotId, lotNo }: RetriedPick): boolean => {
  const refused = body as { lotId?: number | null; lotNo?: string } | null;

  return refused?.lotNo === lotNo || refused?.lotId === lotId;
};

export const resolvedPickIdsOf = (
  rejected: readonly RejectedRecord[],
  pickingOrderId: number,
  retried: RetriedPick,
  itemFilled: boolean,
): string[] =>
  rejected
    .filter(
      ({ entry }) =>
        isPickOf(entry, pickingOrderId) &&
        entry.itemCode === retried.itemCode &&
        (itemFilled || isSameLot(entry.body, retried)),
    )
    .map(({ entry }) => entry.id);
