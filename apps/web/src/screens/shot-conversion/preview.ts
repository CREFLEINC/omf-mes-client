import { messages } from '@omf-mes/i18n';

import type { Mold, OperationPolicyEffective } from './types';

const t = messages.shotConversion.preview;

const RATIO_SCALE = 6;

export const parseQuantity = (text: string): number | null => {
  const trimmed = text.trim();

  if (trimmed === '') return null;

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
};

export const appliedRatio = (effective: OperationPolicyEffective | null): number | null => {
  if (effective === null || !effective.resolved) return null;

  const ratio = effective.valueNumeric;

  return ratio === null || ratio === undefined ? null : ratio;
};

export const matchedScopeText = (effective: OperationPolicyEffective | null): string | null => {
  const code = effective?.matchedScopeCode;

  if (code === null || code === undefined) return null;

  const known = t.matchedScope as Record<string, string | undefined>;

  return known[code] ?? code;
};

export const shotCount = (quantity: number | null, ratio: number | null): number | null =>
  quantity === null || ratio === null ? null : quantity * ratio;

export const cavityMismatch = (cavityCount: number | null, ratio: number | null): string | null => {
  if (cavityCount === null || cavityCount <= 0 || ratio === null) return null;

  const expected = 1 / cavityCount;

  if (expected.toFixed(RATIO_SCALE) === ratio.toFixed(RATIO_SCALE)) return null;

  return t.cavityMismatch(cavityCount, String(Number(expected.toFixed(RATIO_SCALE))));
};

export const cavityOf = (tool: Mold | null): number | null => tool?.cavityCount ?? null;
