import { messages } from '@omf-mes/i18n';

import {
  isLineSelected,
  parseReturnQty,
  readDraftQty,
  type LineDraft,
  type QtyParse,
} from './line-draft';
import { describeLineSelect, type LineSelectState } from './line-select';
import {
  availableQtyOf,
  checkQtyLimit,
  toOnHand,
  toSourceLocations,
  type BalanceSource,
  type OnHand,
  type SourceLocation,
} from './on-hand';
import {
  NO_PENDING_RETURNS,
  pendingOfLot,
  withoutPendingStock,
  type LotPending,
  type PendingReturnLine,
} from './pending-returns';
import type { ReceiptLineView } from './types';

const t = messages.supplierReturn;

export interface ReturnLineRow {
  line: ReceiptLineView;
  ordinal: number;
  select: LineSelectState;
  isSelected: boolean;
  qtyText: string;
  qty: QtyParse;
  onHand: OnHand;
  pendingQty: number;
  sources: SourceLocation[];
  error: string | undefined;
}

export const toReturnLineRows = (
  lines: readonly ReceiptLineView[],
  draft: LineDraft,
  balances: BalanceSource,
  pendingLines: readonly PendingReturnLine[] = NO_PENDING_RETURNS,
): ReturnLineRow[] =>
  lines.map((line, index) => {
    const qtyText = readDraftQty(draft, line.goodsReceiptLineId);
    const qty = parseReturnQty(qtyText);
    const onHand = toOnHand(balances, line);
    const pending = pendingOfLot(pendingLines, line.lotId);
    const select = describePendingSelect(describeLineSelect(line), onHand, pending);

    return {
      line,
      ordinal: index + 1,
      select,
      isSelected: select.kind === 'selectable' && isLineSelected(draft, line.goodsReceiptLineId),
      qtyText,
      qty,
      onHand,
      pendingQty: pending.qty,
      sources: withoutPendingStock(toSourceLocations(balances, line), pending.lines),
      error: toLineError(qty, onHand, pending.qty),
    };
  });

const describePendingSelect = (
  select: LineSelectState,
  onHand: OnHand,
  pending: LotPending,
): LineSelectState => {
  if (select.kind === 'blocked' || pending.qty === 0) return select;
  if (onHand.kind !== 'known' || availableQtyOf(onHand.qty, pending.qty) > 0) return select;

  return { kind: 'blocked', reason: t.pending.lineFull(pending.goodsIssueNos.join(', ')) };
};

const toLineError = (qty: QtyParse, onHand: OnHand, pendingQty: number): string | undefined => {
  if (qty.kind === 'invalid') return qty.message;
  if (qty.kind === 'empty') return undefined;

  const limit = checkQtyLimit(qty.value, onHand, pendingQty);

  return limit.kind === 'over' ? limit.message : undefined;
};

export type ReturnReadyState = { kind: 'ready' } | { kind: 'blocked'; reason: string };

export interface ReturnSelectionView {
  selectedRows: ReturnLineRow[];
  count: number;
  totalQty: number | null;
  totalUomId: number | null;
  ready: ReturnReadyState;
}

export const describeReturnSelection = (rows: readonly ReturnLineRow[]): ReturnSelectionView => {
  const selectedRows = rows.filter((row) => row.isSelected);
  const uomIds = new Set(selectedRows.map((row) => row.line.uomId));
  const hasSingleUom = uomIds.size === 1;
  const [totalUomId] = [...uomIds];

  return {
    selectedRows,
    count: selectedRows.length,
    totalQty: hasSingleUom ? sumQty(selectedRows) : null,
    totalUomId: hasSingleUom ? (totalUomId ?? null) : null,
    ready: judge(selectedRows),
  };
};

const sumQty = (rows: readonly ReturnLineRow[]): number =>
  rows.reduce((sum, row) => (row.qty.kind === 'qty' ? sum + row.qty.value : sum), 0);

const judge = (selectedRows: readonly ReturnLineRow[]): ReturnReadyState => {
  if (selectedRows.length === 0) return { kind: 'blocked', reason: t.reasons.selectNone };
  if (selectedRows.some((row) => row.qty.kind === 'empty')) {
    return { kind: 'blocked', reason: t.reasons.selectQtyMissing };
  }
  if (selectedRows.some((row) => row.error !== undefined)) {
    return { kind: 'blocked', reason: t.reasons.selectQtyInvalid };
  }

  return { kind: 'ready' };
};
