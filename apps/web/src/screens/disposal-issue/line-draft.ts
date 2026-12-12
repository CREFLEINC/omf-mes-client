import { messages } from '@omf-mes/i18n';

const t = messages.disposalIssue;

export interface LineDraft {
  readonly selectedLineIds: readonly number[];
  readonly qtyTexts: Readonly<Record<number, string>>;
}

export const EMPTY_LINE_DRAFT: LineDraft = { selectedLineIds: [], qtyTexts: {} };

export type QtyParse =
  { kind: 'empty' } | { kind: 'invalid'; message: string } | { kind: 'qty'; value: number };

export const parseDisposalQty = (raw: string): QtyParse => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  const value = Number(text);

  if (!Number.isFinite(value)) return { kind: 'invalid', message: t.errors.qtyNotNumber };
  if (value <= 0) return { kind: 'invalid', message: t.errors.qtyNotPositive };

  return { kind: 'qty', value };
};

export const readDraftQty = (draft: LineDraft, goodsReceiptLineId: number): string =>
  draft.qtyTexts[goodsReceiptLineId] ?? '';

export const setDraftQty = (
  draft: LineDraft,
  goodsReceiptLineId: number,
  text: string,
): LineDraft => ({
  ...draft,
  qtyTexts: { ...draft.qtyTexts, [goodsReceiptLineId]: text },
});

export const hasAnyLineDraftValue = (draft: LineDraft): boolean =>
  draft.selectedLineIds.length > 0 || Object.values(draft.qtyTexts).some((text) => text !== '');

export const isLineSelected = (draft: LineDraft, goodsReceiptLineId: number): boolean =>
  draft.selectedLineIds.includes(goodsReceiptLineId);

export const toggleLineSelection = (draft: LineDraft, goodsReceiptLineId: number): LineDraft => ({
  ...draft,
  selectedLineIds: isLineSelected(draft, goodsReceiptLineId)
    ? draft.selectedLineIds.filter((id) => id !== goodsReceiptLineId)
    : [...draft.selectedLineIds, goodsReceiptLineId],
});
