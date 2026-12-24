export interface IssuedLotLike {
  itemId: number;
  inputState: string;
  remainingQty: number;
}

export interface PendingIssueLike {
  itemId: number;
}

export const isLotWaiting = (lot: IssuedLotLike): boolean =>
  lot.inputState === 'NONE' && lot.remainingQty > 0;

export const unfinishedItemIds = (
  lots: readonly IssuedLotLike[],
  pendingIssues: readonly PendingIssueLike[],
): ReadonlySet<number> =>
  new Set([
    ...lots.filter(isLotWaiting).map((lot) => lot.itemId),
    ...pendingIssues.map((issue) => issue.itemId),
  ]);

export interface RequirementLike {
  itemId: number;
  requiredQty: number | null;
  uomId: number;
}

export interface InputLike {
  itemId: number;
  inputQty: number;
  uomId: number;
}

const STOCK_QTY_SCALE = 3;

export const toStockScale = (qty: number): number => Number(qty.toFixed(STOCK_QTY_SCALE));

export const shortItemIds = (
  requirements: readonly RequirementLike[],
  inputs: readonly InputLike[],
): ReadonlySet<number> =>
  new Set(
    requirements
      .filter(({ itemId, requiredQty, uomId }) => {
        if (requiredQty === null) return false;
        const given = inputs.filter((input) => input.itemId === itemId);
        if (given.some((input) => input.uomId !== uomId)) return false;
        const inputQty = given.reduce((sum, input) => sum + input.inputQty, 0);
        return toStockScale(toStockScale(requiredQty) - inputQty) > 0;
      })
      .map(({ itemId }) => itemId),
  );
