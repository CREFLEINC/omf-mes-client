import { messages } from '@omf-mes/i18n';

import {
  isLineSelected,
  parseDisposalQty,
  readDraftQty,
  type LineDraft,
  type QtyParse,
} from './line-draft';
import { describeLineSelect, type LineSelectState } from './line-select';
import { checkQtyLimit, toOnHand, type BalanceSource, type OnHand } from './on-hand';
import type { LineRequest } from './requested-lots';
import type { ReceiptLineView } from './types';

const t = messages.disposalIssue;

export interface DisposalLineRow {
  line: ReceiptLineView;
  ordinal: number;
  select: LineSelectState;
  isSelected: boolean;
  qtyText: string;
  qty: QtyParse;
  onHand: OnHand;
  error: string | undefined;
}

export const toDisposalLineRows = (
  lines: readonly ReceiptLineView[],
  draft: LineDraft,
  balances: BalanceSource,
  requestOf: (line: ReceiptLineView) => LineRequest | null = () => null,
): DisposalLineRow[] =>
  lines.map((line, index) => {
    const request = requestOf(line);
    const select = describeLineSelect(line, request?.goodsIssueNo ?? null);
    const qtyText =
      request === null ? readDraftQty(draft, line.goodsReceiptLineId) : String(request.qty ?? '');
    const qty = parseDisposalQty(qtyText);
    const onHand = toOnHand(balances, line);

    return {
      line,
      ordinal: index + 1,
      select,
      isSelected: select.kind === 'selectable' && isLineSelected(draft, line.goodsReceiptLineId),
      qtyText,
      qty,
      onHand,
      error: request === null ? toLineError(qty, onHand) : undefined,
    };
  });

const toLineError = (qty: QtyParse, onHand: OnHand): string | undefined => {
  if (qty.kind === 'invalid') return qty.message;
  if (qty.kind === 'empty') return undefined;

  const limit = checkQtyLimit(qty.value, onHand);

  return limit.kind === 'over' ? limit.message : undefined;
};

export type DisposalReadyState = { kind: 'ready' } | { kind: 'blocked'; reason: string };

export interface DisposalSelectionView {
  selectedRows: DisposalLineRow[];
  count: number;
  totalQty: number | null;
  totalUomId: number | null;
  ready: DisposalReadyState;
}

export const describeDisposalSelection = (
  rows: readonly DisposalLineRow[],
): DisposalSelectionView => {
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

const sumQty = (rows: readonly DisposalLineRow[]): number =>
  rows.reduce((sum, row) => (row.qty.kind === 'qty' ? sum + row.qty.value : sum), 0);

const judge = (selectedRows: readonly DisposalLineRow[]): DisposalReadyState => {
  if (selectedRows.length === 0) return { kind: 'blocked', reason: t.reasons.selectNone };
  if (selectedRows.some((row) => row.qty.kind === 'empty')) {
    return { kind: 'blocked', reason: t.reasons.selectQtyMissing };
  }
  if (selectedRows.some((row) => row.error !== undefined)) {
    return { kind: 'blocked', reason: t.reasons.selectQtyInvalid };
  }

  return { kind: 'ready' };
};
