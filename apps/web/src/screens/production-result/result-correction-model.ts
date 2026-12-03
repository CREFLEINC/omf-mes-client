import type { components } from '@omf-mes/api-client';

import { areDefectRowsReady, toDefectInputs, type DefectRowDraft } from './defect-draft';
import { GOOD_QTY_MAX_LENGTH } from './quantity-draft';

export type ProductionResult = components['schemas']['ProductionResult'];
export type ProductionResultCorrect = components['schemas']['ProductionResultCorrect'];

/** 서버가 자유 입력을 필수로 받는 사유 — 화면도 같은 조건으로 [정정]을 막는다. */
export const OTHER_CORRECT_REASON = 'OTHER';

/** 정정한 뒤 라벨을 다시 낼 때 먼저 골라 두는 재발행 사유. 목록에 없으면 고르지 않은 채 둔다. */
export const RESULT_CORRECTION_REISSUE_REASON = 'RESULT_CORRECTION';

/**
 * 고치는 칸은 양품과 불량 유형 줄이다. 보류·스크랩·재작업은 POP 가 받지 않는 칸이라 보내지 않는다(원본 값 유지).
 */
export interface CorrectionDraft {
  goodQty: string;
  defects: DefectRowDraft[];
  reasonCode: string | null;
  note: string;
}

export type CorrectionDraftErrors = Partial<
  Record<'goodQty' | 'defects' | 'reasonCode' | 'note', 'qty' | 'defects' | 'reason' | 'note'>
>;

/**
 * 정정할 수 있는 실적 — 정정 체인의 끝만 남긴다. 이미 정정된 실적은 서버가 거절하므로 고르게 두지 않는다.
 * 최근 것이 위다.
 */
export const correctableResults = (results: readonly ProductionResult[]): ProductionResult[] => {
  const corrected = new Set(
    results
      .map((result) => result.correctsProductionResultId)
      .filter((id): id is number => id !== undefined && id !== null),
  );

  return results
    .filter((result) => !corrected.has(result.productionResultId))
    .sort(
      (left, right) =>
        right.occurredAt.localeCompare(left.occurredAt) ||
        right.resultSequence - left.resultSequence,
    );
};

const ORIGINAL_ROW_PREFIX = 'original-';

/**
 * 원본의 유형별 불량을 줄로 편다. 유형 없이 수량만 남은 몫(합 < 불량수량)은 유형이 빈 줄 하나로 둔다 —
 * 불량을 고치려면 그 몫에도 유형을 골라야 유형별 집계에서 빠지지 않는다.
 */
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
  reasonCode: null,
  note: '',
});

/** 줄 순서·키와 무관한 불량 내용 — 원본과 같은지 가르는 데만 쓴다. */
const defectSignature = (rows: readonly DefectRowDraft[]): string =>
  rows
    .map((row) => `${String(row.defectCodeId)}:${String(Number(row.qty))}`)
    .sort()
    .join('|');

export const areDefectsChanged = (
  original: ProductionResult,
  rows: readonly DefectRowDraft[],
): boolean => defectSignature(defectRowsOf(original)) !== defectSignature(rows);

const parseQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.length > GOOD_QTY_MAX_LENGTH) return null;
  const value = Number(trimmed);

  return Number.isFinite(value) && value >= 0 ? value : null;
};

/**
 * 정정 본문. 서버는 생략한 수량 칸을 원본 값으로 채운 뒤 양품 전·후로 LOT 배분을 가르므로, 원본과 같은 양품은
 * 싣지 않아도 결과가 같다 — 바뀐 것만 실어 본문이 무엇을 고쳤는지 읽히게 한다.
 *
 * 불량은 줄이 원본과 다를 때만 싣는다. 실으면 `defects` 가 정정본의 유형별 내역이 되고 합이 불량수량이다 —
 * 안 실으면 서버가 원본 내역을 옮긴다. 줄을 모두 지웠으면 불량수량 0 을 보낸다.
 */
export const buildCorrectBody = (
  original: ProductionResult,
  draft: CorrectionDraft,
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

  if (areDefectsChanged(original, draft.defects)) {
    if (draft.defects.length === 0) body.defectQty = 0;
    else if (!areDefectRowsReady(draft.defects)) errors.defects = 'defects';
    else body.defects = toDefectInputs(draft.defects);
  }

  return { body: Object.keys(errors).length === 0 ? body : null, errors };
};
