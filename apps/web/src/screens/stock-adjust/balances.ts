import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { QtyRead } from './validation';

type InventoryBalanceResponse = components['schemas']['InventoryBalance'];

const t = messages.stockAdjust;

export interface BalanceRow {
  itemId: number;
  lotId: number | null;
  onHandQty: number;
}

export const toBalanceRow = (data: InventoryBalanceResponse): BalanceRow => ({
  itemId: data.itemId,
  lotId: data.lotId ?? null,
  onHandQty: data.onHandQty,
});

export interface BalanceSource {
  rows: readonly BalanceRow[];
  isAsked: boolean;
  isLoading: boolean;
  isError: boolean;
}

export type BookQtyState =
  | { kind: 'known'; qty: number }
  | { kind: 'notAsked' }
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'notFound' };

export const toBookQty = (
  source: BalanceSource,
  itemId: number | null,
  lotId: number | null,
): BookQtyState => {
  if (!source.isAsked) return { kind: 'notAsked' };
  if (source.isError) return { kind: 'failed' };
  if (source.isLoading) return { kind: 'loading' };
  if (itemId === null) return { kind: 'notAsked' };

  const row = source.rows.find(
    (candidate) => candidate.itemId === itemId && candidate.lotId === lotId,
  );

  return row === undefined ? { kind: 'notFound' } : { kind: 'known', qty: row.onHandQty };
};

export const describeQty = (qty: number, uomName: string): string =>
  t.lineTable.qtyWithUom(String(qty), uomName).trim();

export const describeBookQty = (state: BookQtyState, uomName: string): string => {
  switch (state.kind) {
    case 'known':
      return describeQty(state.qty, uomName);
    case 'loading':
      return t.bookQty.loading;
    case 'failed':
      return t.bookQty.failed;
    case 'notAsked':
    case 'notFound':
      return t.values.empty;
  }
};

export type ActualQtyState = { kind: 'known'; qty: number } | { kind: 'unknown' };

export const deriveActualQty = (book: BookQtyState, diff: QtyRead): ActualQtyState =>
  book.kind === 'known' && diff.kind === 'qty'
    ? { kind: 'known', qty: book.qty + diff.value }
    : { kind: 'unknown' };

export const describeActualQty = (state: ActualQtyState, uomName: string): string =>
  state.kind === 'known' ? describeQty(state.qty, uomName) : t.values.empty;
