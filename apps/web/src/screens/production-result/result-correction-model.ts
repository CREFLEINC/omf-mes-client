import type { components } from '@omf-mes/api-client';

import {
  areDefectRowsReady,
  sumDefectQty,
  toDefectInputs,
  type DefectRowDraft,
} from './defect-draft';
import { GOOD_QTY_MAX_LENGTH } from './quantity-draft';

export type ProductionResult = components['schemas']['ProductionResult'];
export type ProductionResultCorrect = components['schemas']['ProductionResultCorrect'];
export type ProductionResultCancel = components['schemas']['ProductionResultCancel'];

export const isCancelledResult = (result: ProductionResult): boolean => result.cancelled === true;

export const buildCancelBody = (
  reasonCode: string | null,
  noteText: string,
): ProductionResultCancel | null => {
  const note = noteText.trim();
  if (reasonCode === null || reasonCode === '') return null;
  if (reasonCode === OTHER_CORRECT_REASON && note === '') return null;

  return note === '' ? { reasonCode } : { reasonCode, note };
};

export const OTHER_CORRECT_REASON = 'OTHER';

export const RESULT_CORRECTION_REISSUE_REASON = 'RESULT_CORRECTION';

export const NEW_LOT = 'new';

export interface CorrectionDraft {
  goodQty: string;
  defects: DefectRowDraft[];
  lotId: number | typeof NEW_LOT | null;
  reasonCode: string | null;
  note: string;
}

export type CorrectionDraftErrors = Partial<
  Record<
    'goodQty' | 'defects' | 'lotId' | 'reasonCode' | 'note',
    'qty' | 'defects' | 'lot' | 'reason' | 'note'
  >
>;

type LotAllocation = NonNullable<ProductionResult['lotAllocations']>[number];

export const newestFirst = (results: readonly ProductionResult[]): ProductionResult[] =>
  [...results].sort(
    (left, right) =>
      right.occurredAt.localeCompare(left.occurredAt) || right.resultSequence - left.resultSequence,
  );

export const changedLots = (
  original: ProductionResult,
  corrected: ProductionResult,
): LotAllocation[] => {
  const before = new Map(
    (original.lotAllocations ?? []).map((allocation) => [
      allocation.lotId,
      allocation.allocatedQty,
    ]),
  );

  return (corrected.lotAllocations ?? []).filter(
    (allocation) => (before.get(allocation.lotId) ?? 0) !== allocation.allocatedQty,
  );
};

const ORIGINAL_ROW_PREFIX = 'original-';

export const defectRowsOf = (result: ProductionResult): DefectRowDraft[] => {
  const typed = (result.defects ?? []).map((defect, index) => ({
    key: `${ORIGINAL_ROW_PREFIX}${String(index)}`,
    defectCodeId: defect.defectCodeId,
    qty: String(defect.qty),
  }));
  const typedSum = (result.defects ?? []).reduce((sum, defect) => sum + defect.qty, 0);
  const untyped = Math.round((result.defectQty - typedSum) * 1e6) / 1e6;

  return untyped > 0
    ? [...typed, { key: `${ORIGINAL_ROW_PREFIX}untyped`, defectCodeId: null, qty: String(untyped) }]
    : typed;
};

export const createCorrectionDraft = (result: ProductionResult): CorrectionDraft => ({
  goodQty: String(result.goodQty),
  defects: defectRowsOf(result),
  lotId: null,
  reasonCode: null,
  note: '',
});

const defectSignature = (rows: readonly DefectRowDraft[]): string =>
  rows
    .map((row) => `${String(row.defectCodeId)}:${String(Number(row.qty))}`)
    .sort()
    .join('|');

export const areDefectsChanged = (
  original: ProductionResult,
  rows: readonly DefectRowDraft[],
): boolean => defectSignature(defectRowsOf(original)) !== defectSignature(rows);

export type LotRule = 'auto' | 'asked' | 'refused';

export const isLotNeeded = (
  original: ProductionResult,
  goodQtyText: string,
  rule: LotRule = 'auto',
): boolean => {
  const goodQty = parseQty(goodQtyText);
  if (goodQty === null || goodQty <= 0 || rule === 'refused') return false;

  return (
    rule === 'asked' || (original.goodQty === 0 && (original.lotAllocations ?? []).length === 0)
  );
};

const parseQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.length > GOOD_QTY_MAX_LENGTH) return null;
  const value = Number(trimmed);

  return Number.isFinite(value) && value >= 0 ? value : null;
};

export const buildCorrectBody = (
  original: ProductionResult,
  draft: CorrectionDraft,
  lotRule: LotRule = 'auto',
): { body: ProductionResultCorrect | null; errors: CorrectionDraftErrors } => {
  const errors: CorrectionDraftErrors = {};
  const reasonCode = draft.reasonCode ?? '';
  const note = draft.note.trim();
  if (reasonCode === '') errors.reasonCode = 'reason';
  if (reasonCode === OTHER_CORRECT_REASON && note === '') errors.note = 'note';

  const body: ProductionResultCorrect = { reasonCode };
  if (note !== '') body.note = note;
  const goodQty = parseQty(draft.goodQty);
  if (goodQty === null) errors.goodQty = 'qty';
  else if (goodQty !== original.goodQty) body.goodQty = goodQty;
  if (isLotNeeded(original, draft.goodQty, lotRule)) {
    if (draft.lotId === null) errors.lotId = 'lot';
    else if (draft.lotId === NEW_LOT) body.newLot = true;
    else body.lotId = draft.lotId;
  }

  if (areDefectsChanged(original, draft.defects)) {
    if (draft.defects.length === 0) body.defectQty = 0;
    else if (!areDefectRowsReady(draft.defects)) errors.defects = 'defects';
    else body.defects = toDefectInputs(draft.defects);
  }

  return { body: Object.keys(errors).length === 0 ? body : null, errors };
};

export const correctedQuantities = (
  original: ProductionResult,
  body: ProductionResultCorrect,
): { goodQty: number; defectQty: number } => ({
  goodQty: body.goodQty ?? original.goodQty,
  defectQty:
    body.defects !== undefined
      ? sumDefectQty(body.defects)
      : (body.defectQty ?? original.defectQty),
});
