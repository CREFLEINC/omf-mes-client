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
  /** 양품을 받을 LOT — 배분이 없던 실적에 양품을 넣을 때만 쓴다(`isLotNeeded`). */
  lotId: number | null;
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

/** 정정할 실적 목록의 차례 — 최근 것이 위다. 정정 체인의 끝만 고르는 것은 서버(`latestOnly`)가 한다. */
export const newestFirst = (results: readonly ProductionResult[]): ProductionResult[] =>
  [...results].sort(
    (left, right) =>
      right.occurredAt.localeCompare(left.occurredAt) || right.resultSequence - left.resultSequence,
  );

/**
 * 정정으로 수량이 바뀐 LOT — 정정본의 배분(0 이 된 LOT 도 0 으로 실린다)을 원본 배분과 견준다. 라벨을 다시 낼
 * 대상이다.
 */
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
  lotId: null,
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

/**
 * 정정 양품을 받을 LOT 을 골라야 하는가. 배분이 하나도 없던 실적(양품 0 · 불량만)에 양품을 넣으면 서버가 나눌 LOT 을
 * 모른다 — 그때만 `lotId` 를 받고, 그 밖에 실으면 서버가 거절한다. 배분이 0 이 된 행이 남은 실적은 그 LOT 들에 나눈다.
 * 판정은 정정 체인 전체를 보는 서버가 정본이라 `rule` 로 뒤집는다 — 서버가 LOT 을 요구했으면(`asked`) 받고, 거절했으면
 * (`refused`, 조상에 배분이 있는 옛 정정본) 받지 않는다. 화면은 이 실적 행의 배분만 본다.
 */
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
    else body.lotId = draft.lotId;
  }

  if (areDefectsChanged(original, draft.defects)) {
    if (draft.defects.length === 0) body.defectQty = 0;
    else if (!areDefectRowsReady(draft.defects)) errors.defects = 'defects';
    else body.defects = toDefectInputs(draft.defects);
  }

  return { body: Object.keys(errors).length === 0 ? body : null, errors };
};
