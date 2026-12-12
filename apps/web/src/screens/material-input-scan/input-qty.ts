
export type QtyDraft = string;

export type QtyProblem = 'empty' | 'format' | 'notPositive';

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

export const validateQty = (draft: QtyDraft): QtyProblem | null => {
  const value = draft.trim();

  if (value === '') return 'empty';
  if (!DECIMAL_PATTERN.test(value)) return 'format';

  return Number(value) > 0 ? null : 'notPositive';
};

export const qtyText = (qty: number): string => String(Number(qty.toFixed(6)));

export const exceedsDecimalScale = (draft: QtyDraft, decimalScale: number): boolean =>
  (draft.trim().split('.')[1] ?? '').length > decimalScale;

export const toInputQty = (draft: QtyDraft): number | null =>
  validateQty(draft) === null ? Number(draft.trim()) : null;

export type QtyDrafts = Readonly<Record<number, QtyDraft>>;

export const EMPTY_QTY_DRAFTS: QtyDrafts = {};

export const readQty = (drafts: QtyDrafts, lotId: number): QtyDraft => drafts[lotId] ?? '';

export const writeQty = (drafts: QtyDrafts, lotId: number, draft: QtyDraft): QtyDrafts => ({
  ...drafts,
  [lotId]: draft,
});

export const dropQty = (drafts: QtyDrafts, lotId: number): QtyDrafts => {
  const { [lotId]: _dropped, ...rest } = drafts;

  return rest;
};
