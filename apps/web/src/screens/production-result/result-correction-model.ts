import type { components } from '@omf-mes/api-client';

import { GOOD_QTY_MAX_LENGTH } from './quantity-draft';

export type ProductionResult = components['schemas']['ProductionResult'];
export type ProductionResultCorrect = components['schemas']['ProductionResultCorrect'];

/** 서버가 자유 입력을 필수로 받는 사유 — 화면도 같은 조건으로 [정정]을 막는다. */
export const OTHER_CORRECT_REASON = 'OTHER';

/** 정정한 뒤 라벨을 다시 낼 때 먼저 골라 두는 재발행 사유. 목록에 없으면 고르지 않은 채 둔다. */
export const RESULT_CORRECTION_REISSUE_REASON = 'RESULT_CORRECTION';

/** 이 화면이 고치는 수량 칸. 보류·스크랩·재작업은 POP 가 받지 않는 칸이라 보내지 않는다(원본 값 유지). */
export const CORRECTION_QTY_FIELDS = ['goodQty', 'defectQty'] as const;
export type CorrectionQtyField = (typeof CORRECTION_QTY_FIELDS)[number];

export interface CorrectionDraft {
  goodQty: string;
  defectQty: string;
  reasonCode: string | null;
  note: string;
}

export type CorrectionDraftField = keyof CorrectionDraft;

export type CorrectionDraftErrors = Partial<
  Record<CorrectionDraftField, 'qty' | 'reason' | 'note'>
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

export const createCorrectionDraft = (result: ProductionResult): CorrectionDraft => ({
  goodQty: String(result.goodQty),
  defectQty: String(result.defectQty),
  reasonCode: null,
  note: '',
});

const parseQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '' || trimmed.length > GOOD_QTY_MAX_LENGTH) return null;
  const value = Number(trimmed);

  return Number.isFinite(value) && value >= 0 ? value : null;
};

/**
 * 정정 본문. 원본과 같은 수량은 싣지 않는다 — 서버가 «바뀐 칸»으로 LOT 수량 변경과 이력 검사를 가른다.
 * 사유만 고치는 정정(수량 그대로)도 보낸다.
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
  for (const field of CORRECTION_QTY_FIELDS) {
    const value = parseQty(draft[field]);
    if (value === null) {
      errors[field] = 'qty';
      continue;
    }
    if (value !== original[field]) body[field] = value;
  }

  return { body: Object.keys(errors).length === 0 ? body : null, errors };
};
