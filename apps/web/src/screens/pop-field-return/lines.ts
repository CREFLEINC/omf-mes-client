import type { components } from '@omf-mes/api-client';

/**
 * P-02-16 반납 처리의 순수 판정(피처 020 이야기 4). 셈(출고 · 반납 · 폐기)은 서버 `issued-lots` 값 그대로다 —
 * 화면은 「반납 가능 양」만 그 값으로 미리 알리고, 막는 것은 서버 409 `QTY_EXCEEDED` 다(I-1).
 */

export type IssuedLotRow = components['schemas']['IssuedLotRow'];
type WorkOrder = components['schemas']['WorkOrder'];

/** 현장 반납 가능 양 = 출고 − 현장 반납 − 폐기(창고 반납과는 큰 쪽만 세므로 창고 반납은 빼지 않는다 · I-1). */
export const returnableOf = (lot: IssuedLotRow): number =>
  Math.max(0, lot.issuedQty - lot.fieldReturnQty - lot.scrappedQty);

/** 이 W/O 로 나간 자재 LOT — 출고 없는 채움 LOT 은 현장 반납 대상이 아니다. 나중에 나간 LOT 이 위. */
export const issuedLotsOf = (rows: readonly IssuedLotRow[]): IssuedLotRow[] =>
  rows
    .filter((row) => row.issuedQty > 0)
    .sort((left, right) => {
      const l = left.lastIssuedAt === undefined ? 0 : Date.parse(left.lastIssuedAt);
      const r = right.lastIssuedAt === undefined ? 0 : Date.parse(right.lastIssuedAt);
      return r - l;
    });

/** 스캔한 번호의 LOT — 이 W/O 로 나간 LOT 이 아니면 `null`(서버도 400 으로 막는다 · US4-3). */
export const findIssuedLot = (rows: readonly IssuedLotRow[], lotNo: string): IssuedLotRow | null =>
  issuedLotsOf(rows).find((row) => row.lotNo === lotNo.trim()) ?? null;

/** 수량 칸 글 → 수(0 보다 큰 유한수만). */
export const parseReturnQty = (text: string): number | null => {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) && value > 0 ? value : null;
};

export type ReturnQtyProblem = 'empty' | 'over';

export const returnQtyProblemOf = (text: string, returnable: number): ReturnQtyProblem | null => {
  const qty = parseReturnQty(text);
  if (qty === null) return 'empty';
  return qty > returnable ? 'over' : null;
};

export type FieldReturnWorkOrderState = 'open' | 'notFinalized' | 'finalized';

/** W/O 상태 — 진행 · 마감(최종 마감 전) · 마감(최종 마감). 최종 마감이면 반납 처리할 수 없다(US4-6 · FR-025). */
export const workOrderStateOf = (workOrder: WorkOrder): FieldReturnWorkOrderState => {
  if (workOrder.finalizedAt !== undefined && workOrder.finalizedAt !== null) return 'finalized';
  return workOrder.statusCode === 'CLOSED' ? 'notFinalized' : 'open';
};
