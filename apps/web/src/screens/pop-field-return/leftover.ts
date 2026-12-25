import {
  canTransfer,
  defaultTransferQtyText,
  hasUntransferredQty,
  isInProcessProductionLot,
  issuedLotsOf,
  lotReturnableOf,
  parseReturnQty,
  returnableOf,
  type IssuedLotRow,
  type TransferTarget,
} from './lines';

export type LeftoverLot = IssuedLotRow;
export type LeftoverChoice = 'transfer' | 'return' | 'lotReturn';

export const leftoverLotsOf = (rows: readonly LeftoverLot[]): LeftoverLot[] =>
  issuedLotsOf(rows).filter((row) => {
    if (isInProcessProductionLot(row))
      return lotReturnableOf(row) > 0 && (row.leftoverQty === undefined || row.leftoverQty > 0);
    return row.leftoverQty === undefined
      ? hasUntransferredQty(row)
      : row.leftoverQty > 0 && row.remainingQty > 0;
  });

const roundQty = (qty: number): number => Number(qty.toFixed(6));

export const leftQtyOf = (lot: LeftoverLot): number => lot.leftoverQty ?? lot.remainingQty;

export const afterScrap = (lot: LeftoverLot, scrappedQty: number): LeftoverLot =>
  scrappedQty === 0
    ? lot
    : {
        ...lot,
        remainingQty: roundQty(Math.max(0, lot.remainingQty - scrappedQty)),
        ...(lot.leftoverQty === undefined
          ? {}
          : { leftoverQty: roundQty(Math.max(0, lot.leftoverQty - scrappedQty)) }),
      };

export const scrappedAll = (lot: LeftoverLot): boolean =>
  !isInProcessProductionLot(lot) && leftQtyOf(lot) <= 0;

export const qtyLimitOf = (lot: LeftoverLot, choice: LeftoverChoice): number =>
  choice === 'lotReturn'
    ? lotReturnableOf(lot)
    : choice === 'return'
      ? returnableOf(lot)
      : lot.remainingQty;

/** 창고로 반납할 수량 기본값 = 잔량(반납 가능 양을 넘지 않게) — 반납 기록 · 반납 라벨의 수량이다(#2772). */
export const returnQtyTextOf = (lot: LeftoverLot): string =>
  defaultTransferQtyText(leftQtyOf(lot), returnableOf(lot));

export const leftoverChoiceOf = (
  lot: LeftoverLot,
  transferable: boolean,
  picked: LeftoverChoice | undefined,
): LeftoverChoice => {
  const fallback: LeftoverChoice = isInProcessProductionLot(lot) ? 'lotReturn' : 'return';
  if (!transferable) return fallback;
  return picked === 'transfer' || picked === fallback ? picked : 'transfer';
};

export const transferableLot = (lot: LeftoverLot, targetAccepts: boolean): boolean =>
  targetAccepts && canTransfer(lot);

export const leftoverQtyTextOf = (
  lot: LeftoverLot,
  lots: readonly LeftoverLot[],
  itemSurplusQty: number | null | undefined,
): string => {
  if (isInProcessProductionLot(lot))
    return defaultTransferQtyText(lot.leftoverQty ?? lotReturnableOf(lot), lotReturnableOf(lot));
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

export type LeftoverProblem = {
  kind: 'empty' | 'over';
  choice: LeftoverChoice;
  lotNo: string;
  limitQty: number;
};

export const leftoverProblemOf = (
  rows: readonly { lot: LeftoverLot; choice: LeftoverChoice; qtyText: string }[],
): LeftoverProblem | null => {
  for (const row of rows) {
    const qty = parseReturnQty(row.qtyText);
    const base = {
      choice: row.choice,
      lotNo: row.lot.lotNo,
      limitQty: qtyLimitOf(row.lot, row.choice),
    };
    if (qty === null) return { kind: 'empty', ...base };
    if (qty > base.limitQty) return { kind: 'over', ...base };
  }
  return null;
};

export const lotTailOf = (lotNo: string): string => {
  const parts = lotNo.split('|');
  return parts[parts.length - 1] ?? lotNo;
};
