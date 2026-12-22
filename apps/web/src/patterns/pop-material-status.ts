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
