import { messages } from '@omf-mes/i18n';

import type { BalanceView, ReceiptLineView } from './types';

const t = messages.supplierReturn;

export interface ItemBalance {
  itemId: number;
  entries: readonly BalanceView[];
  isLoading: boolean;
  isError: boolean;
  truncated: boolean;
}

export interface BalanceSource {
  items: readonly ItemBalance[];
  isError: boolean;
  truncated: boolean;
}

export type OnHandUnknownReason = 'failed' | 'truncated' | 'notFound' | 'uomMismatch';

export type OnHand =
  | { kind: 'known'; qty: number; uomId: number }
  | { kind: 'loading' }
  | { kind: 'unknown'; reason: OnHandUnknownReason };

export const toOnHand = (source: BalanceSource, line: ReceiptLineView): OnHand => {
  const item = source.items.find((candidate) => candidate.itemId === line.itemId);

  if (item === undefined) return { kind: 'loading' };
  if (item.isError) return { kind: 'unknown', reason: 'failed' };
  if (item.isLoading) return { kind: 'loading' };
  if (item.truncated) return { kind: 'unknown', reason: 'truncated' };

  const rows = item.entries.filter((entry) => entry.lotId === line.lotId);

  if (rows.length === 0) return { kind: 'unknown', reason: 'notFound' };

  if (rows.some((row) => row.uomId !== line.uomId)) {
    return { kind: 'unknown', reason: 'uomMismatch' };
  }

  return {
    kind: 'known',
    qty: rows.reduce((sum, row) => sum + row.onHandQty, 0),
    uomId: line.uomId,
  };
};

export type QtyLimit =
  { kind: 'within' } | { kind: 'over'; message: string } | { kind: 'unmeasured' };

export const availableQtyOf = (onHandQty: number, pendingQty: number): number =>
  Math.max(0, Number((onHandQty - pendingQty).toFixed(6)));

export const checkQtyLimit = (qty: number, onHand: OnHand, pendingQty = 0): QtyLimit => {
  if (onHand.kind !== 'known') return { kind: 'unmeasured' };

  const available = availableQtyOf(onHand.qty, pendingQty);

  if (qty <= available) return { kind: 'within' };

  return {
    kind: 'over',
    message:
      pendingQty > 0
        ? t.pending.overAvailable(available, onHand.qty, pendingQty)
        : t.errors.qtyOverOnHand(onHand.qty),
  };
};

export const describeOnHand = (onHand: OnHand, uomName: string): string => {
  switch (onHand.kind) {
    case 'known':
      return t.lineTable.onHandQtyPair(onHand.qty, uomName);
    case 'loading':
      return t.values.onHandLoading;
    case 'unknown':
      return t.values.onHandUnknown;
  }
};

export interface SourceLocation {
  locationId: number;
  qty: number;
}

export const toSourceLocations = (
  source: BalanceSource,
  line: ReceiptLineView,
): SourceLocation[] => {
  if (toOnHand(source, line).kind !== 'known') return [];
  const item = source.items.find((candidate) => candidate.itemId === line.itemId);
  const byLocation = new Map<number, number>();
  for (const entry of item?.entries ?? []) {
    if (entry.lotId !== line.lotId || entry.locationId === null) continue;
    byLocation.set(entry.locationId, (byLocation.get(entry.locationId) ?? 0) + entry.onHandQty);
  }

  return [...byLocation]
    .map(([locationId, qty]) => ({ locationId, qty }))
    .filter((location) => location.qty > 0)
    .sort((left, right) => right.qty - left.qty || left.locationId - right.locationId);
};
