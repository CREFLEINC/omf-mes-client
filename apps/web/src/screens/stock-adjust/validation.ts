import { messages } from '@omf-mes/i18n';

import type { AdjustLineDraft } from './types';

const t = messages.stockAdjust;

export type LineFieldName = 'locationId' | 'itemId' | 'uomId' | 'adjustmentQty';

export const lineFieldId = (key: string, field: LineFieldName): string => `${key}.${field}`;

export type QtyRead = { kind: 'empty' } | { kind: 'invalid' } | { kind: 'qty'; value: number };

export const readQty = (raw: string): QtyRead => {
  const text = raw.trim();

  if (text === '') return { kind: 'empty' };

  const value = Number(text);

  if (!Number.isFinite(value)) return { kind: 'invalid' };

  return { kind: 'qty', value };
};

const adjustmentQtyError = (raw: string): string | null => {
  const parsed = readQty(raw);

  if (parsed.kind === 'empty') return t.errors.adjustmentQtyRequired;
  if (parsed.kind === 'invalid') return t.errors.adjustmentQtyNotNumber;

  return null;
};

export const isExcludedLine = (line: AdjustLineDraft): boolean => {
  const parsed = readQty(line.adjustmentQtyText);

  return parsed.kind === 'qty' && parsed.value === 0;
};

export const excludedLineCount = (lines: readonly AdjustLineDraft[]): number =>
  lines.filter(isExcludedLine).length;

export interface LineValidation {
  errors: Record<string, string>;
}

export const validateLines = (lines: readonly AdjustLineDraft[]): LineValidation => {
  const errors: Record<string, string> = {};

  for (const line of lines) {
    if (line.locationId === '') {
      errors[lineFieldId(line.key, 'locationId')] = t.errors.locationRequired;
    }

    if (line.itemId === '') errors[lineFieldId(line.key, 'itemId')] = t.errors.itemRequired;
    if (line.uomId === '') errors[lineFieldId(line.key, 'uomId')] = t.errors.uomRequired;

    const qtyError = adjustmentQtyError(line.adjustmentQtyText);

    if (qtyError !== null) errors[lineFieldId(line.key, 'adjustmentQty')] = qtyError;
  }

  return { errors };
};
