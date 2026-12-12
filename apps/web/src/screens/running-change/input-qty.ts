
export type QtyDraft = string;

export type QtyProblem = 'empty' | 'format' | 'notPositive';

const DECIMAL_PATTERN = /^\d+(\.\d+)?$/;

export const validateQty = (draft: QtyDraft): QtyProblem | null => {
  const value = draft.trim();

  if (value === '') return 'empty';
  if (!DECIMAL_PATTERN.test(value)) return 'format';

  return Number(value) > 0 ? null : 'notPositive';
};

export const toInputQty = (draft: QtyDraft): number | null =>
  validateQty(draft) === null ? Number(draft.trim()) : null;
