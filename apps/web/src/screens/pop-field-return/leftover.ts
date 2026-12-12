import {
  canTransfer,
  defaultTransferQtyText,
  issuedLotsOf,
  parseReturnQty,
  type IssuedLotRow,
  type TransferTarget,
} from './lines';

export type LeftoverLot = IssuedLotRow;
export type LeftoverChoice = 'transfer' | 'return';

export const leftoverLotsOf = (rows: readonly LeftoverLot[]): LeftoverLot[] =>
  issuedLotsOf(rows).filter((row) =>
    row.leftoverQty === undefined ? canTransfer(row) : row.leftoverQty > 0 && row.remainingQty > 0,
  );

export const transferableLot = (lot: LeftoverLot, targetAccepts: boolean): boolean =>
  targetAccepts && canTransfer(lot);

export const leftoverQtyTextOf = (
  lot: LeftoverLot,
  lots: readonly LeftoverLot[],
  itemSurplusQty: number | null | undefined,
): string => {
  if (lot.leftoverQty !== undefined)
    return defaultTransferQtyText(lot.leftoverQty, lot.remainingQty);
  const sameItem = lots.filter((row) => row.itemId === lot.itemId).length;
  return sameItem === 1 ? defaultTransferQtyText(itemSurplusQty ?? null, lot.remainingQty) : '';
};

export const targetsUnionOf = (lists: readonly (readonly TransferTarget[])[]): TransferTarget[] => {
  const seen = new Map<number, TransferTarget>();
  for (const list of lists) for (const target of list) seen.set(target.workOrderId, target);
  return [...seen.values()].sort((left, right) => startOf(left) - startOf(right));
};

const startOf = (target: { plannedStartAt?: string | null }): number => {
  const at = target.plannedStartAt;
  const ms = at === undefined || at === null ? Number.NaN : Date.parse(at);
  return Number.isNaN(ms) ? Number.POSITIVE_INFINITY : ms;
};

export const defaultTargetIdOf = (
  lots: readonly LeftoverLot[],
  targets: readonly TransferTarget[],
  plannedStartAt: string | undefined,
): number | null => {
  const planned = lots.find((lot) => lot.transferPlan !== undefined)?.transferPlan;
  if (planned !== undefined) return planned.toWorkOrderId;
  const own = plannedStartAt === undefined ? Number.NaN : Date.parse(plannedStartAt);
  const later = Number.isNaN(own) ? targets : targets.filter((target) => startOf(target) > own);
  return later[0]?.workOrderId ?? null;
};

export type LeftoverProblem = { kind: 'empty' | 'over'; lotNo: string; remainingQty: number };

export const leftoverProblemOf = (
  rows: readonly { lot: LeftoverLot; choice: LeftoverChoice; qtyText: string }[],
): LeftoverProblem | null => {
  for (const row of rows) {
    if (row.choice !== 'transfer') continue;
    const qty = parseReturnQty(row.qtyText);
    if (qty === null)
      return { kind: 'empty', lotNo: row.lot.lotNo, remainingQty: row.lot.remainingQty };
    if (qty > row.lot.remainingQty)
      return { kind: 'over', lotNo: row.lot.lotNo, remainingQty: row.lot.remainingQty };
  }
  return null;
};

export const lotTailOf = (lotNo: string): string => {
  const parts = lotNo.split('|');
  return parts[parts.length - 1] ?? lotNo;
};
