import { messages } from '@omf-mes/i18n';

import type { CountLineView } from './types';
import { CODE_MAX } from './validation';

const t = messages.stocktaking;

export interface LineDraftEntry {
  countedQty: string;
  varianceReason: string;
  enteredAt?: string;
  bookAtEntry?: number;
}

const EMPTY_ENTRY: LineDraftEntry = { countedQty: '', varianceReason: '' };

export type LineDrafts = Readonly<Record<number, LineDraftEntry>>;

export const EMPTY_LINE_DRAFTS: LineDrafts = {};

export type QtyParse =
  { kind: 'empty' } | { kind: 'invalid'; message: string } | { kind: 'qty'; value: number };

export const parseCountedQty = (raw: string): QtyParse => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  const value = Number(text);

  if (!Number.isFinite(value)) return { kind: 'invalid', message: t.errors.qtyNotNumber };
  if (value < 0) return { kind: 'invalid', message: t.errors.qtyNegative };

  return { kind: 'qty', value };
};

export const nonNegativeQtyText = (value: string): string => {
  const [head, ...rest] = value.replace(/[^0-9.]/g, '').split('.');

  return rest.length === 0 ? (head ?? '') : `${head ?? ''}.${rest.join('')}`;
};

export type ReasonParse =
  { kind: 'none' } | { kind: 'invalid'; message: string } | { kind: 'code'; value: string };

export const parseVarianceReason = (raw: string): ReasonParse => {
  const text = raw.trim();

  if (text === '') return { kind: 'none' };
  if (text.length > CODE_MAX) return { kind: 'invalid', message: t.errors.codeTooLong(CODE_MAX) };

  return { kind: 'code', value: text };
};

export const readDraftQty = (drafts: LineDrafts, line: CountLineView): string =>
  drafts[line.inventoryCountLineId]?.countedQty ?? '';

export const readDraftReason = (drafts: LineDrafts, line: CountLineView): string =>
  drafts[line.inventoryCountLineId]?.varianceReason ?? '';

const patchEntry = (
  drafts: LineDrafts,
  inventoryCountLineId: number,
  patch: Partial<LineDraftEntry>,
): LineDrafts => ({
  ...drafts,
  [inventoryCountLineId]: { ...(drafts[inventoryCountLineId] ?? EMPTY_ENTRY), ...patch },
});

export const setDraftQty = (
  drafts: LineDrafts,
  inventoryCountLineId: number,
  countedQty: string,
): LineDrafts => patchEntry(drafts, inventoryCountLineId, { countedQty });

export const setDraftReason = (
  drafts: LineDrafts,
  inventoryCountLineId: number,
  varianceReason: string,
): LineDrafts => patchEntry(drafts, inventoryCountLineId, { varianceReason });

export const hasAnyLineDraftValue = (drafts: LineDrafts): boolean =>
  Object.values(drafts).some(
    (entry) => entry.countedQty.trim() !== '' || entry.varianceReason.trim() !== '',
  );
