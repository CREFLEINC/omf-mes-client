import { messages } from '@omf-mes/i18n';

import { formatQty, type ReturnLineSource } from './types';

export interface LineDraft {
  source: ReturnLineSource;
  qtyText: string;
}

export const toLineDrafts = (sources: readonly ReturnLineSource[]): LineDraft[] =>
  sources.map((source) => ({ source, qtyText: '' }));

export const parseQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  return Number(trimmed.replace(/,/g, ''));
};

export const validateLines = (drafts: readonly LineDraft[]): Record<string, string> => {
  const t = messages.returnReceipt.lines;
  const errors: Record<string, string> = {};

  for (const draft of drafts) {
    const qty = parseQty(draft.qtyText);
    if (qty === null || qty === 0) continue;
    if (Number.isNaN(qty)) {
      errors[draft.source.key] = t.qtyNotNumber;
    } else if (qty < 0) {
      errors[draft.source.key] = t.qtyTooSmall;
    } else if (draft.source.shippedQty !== null && qty > draft.source.shippedQty) {
      errors[draft.source.key] = t.qtyExceeds(formatQty(draft.source.shippedQty));
    }
  }

  return errors;
};

export interface ActiveLine {
  source: ReturnLineSource;
  qty: number;
}

export const activeLines = (drafts: readonly LineDraft[]): ActiveLine[] => {
  const errors = validateLines(drafts);

  return drafts.flatMap((draft) => {
    const qty = parseQty(draft.qtyText);
    if (qty === null || Number.isNaN(qty) || qty <= 0) return [];
    if (errors[draft.source.key] !== undefined) return [];
    return [{ source: draft.source, qty }];
  });
};

export const totalQty = (lines: readonly ActiveLine[]): { qty: number; uomId: number } | null => {
  if (lines.length === 0) return null;
  const uomId = lines[0]?.source.uomId;
  if (uomId === undefined || lines.some((line) => line.source.uomId !== uomId)) return null;

  return { qty: lines.reduce((sum, line) => sum + line.qty, 0), uomId };
};

export const setLineQty = (
  drafts: readonly LineDraft[],
  key: string,
  qtyText: string,
): LineDraft[] => drafts.map((draft) => (draft.source.key === key ? { ...draft, qtyText } : draft));

export const addLineSource = (
  drafts: readonly LineDraft[],
  source: ReturnLineSource,
): { drafts: LineDraft[]; duplicate: LineDraft | null } => {
  const existing = drafts.find((draft) => draft.source.lotId === source.lotId);
  if (existing !== undefined) return { drafts: [...drafts], duplicate: existing };

  return { drafts: [...drafts, { source, qtyText: '' }], duplicate: null };
};

export const removeLine = (drafts: readonly LineDraft[], key: string): LineDraft[] =>
  drafts.filter((draft) => draft.source.key !== key);

export const hasLineInput = (drafts: readonly LineDraft[]): boolean =>
  drafts.some((draft) => draft.qtyText.trim() !== '');
