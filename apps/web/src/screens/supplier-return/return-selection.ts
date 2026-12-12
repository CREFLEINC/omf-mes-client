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
  checkQtyLimit,
  toOnHand,
  toSourceLocations,
  type BalanceSource,
  type OnHand,
  type SourceLocation,
} from './on-hand';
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
  sources: SourceLocation[];
  error: string | undefined;
}

export const toReturnLineRows = (
  lines: readonly ReceiptLineView[],
  draft: LineDraft,
  balances: BalanceSource,
): ReturnLineRow[] =>
  lines.map((line, index) => {
    const select = describeLineSelect(line);
    const qtyText = readDraftQty(draft, line.goodsReceiptLineId);
    const qty = parseReturnQty(qtyText);
    const onHand = toOnHand(balances, line);

    return {
      line,
      ordinal: index + 1,
      select,
      isSelected: select.kind === 'selectable' && isLineSelected(draft, line.goodsReceiptLineId),
      qtyText,
      qty,
      onHand,
      sources: toSourceLocations(balances, line),
      error: toLineError(qty, onHand),
    };
  });

const toLineError = (qty: QtyParse, onHand: OnHand): string | undefined => {
  if (qty.kind === 'invalid') return qty.message;
  if (qty.kind === 'empty') return undefined;

  const limit = checkQtyLimit(qty.value, onHand);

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
