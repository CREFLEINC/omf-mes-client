import type { components } from '@omf-mes/api-client';

/**
 * P-02-16 반납 처리의 순수 판정(피처 020 이야기 4). 셈(출고 · 반납 · 폐기 · 이관)은 서버 `issued-lots` 값 그대로다 —
 * 화면은 「반납 가능 양」 · 「남은 양」만 그 값으로 미리 알리고, 막는 것은 서버 409 `QTY_EXCEEDED` 다(I-1).
 */

export type IssuedLotRow = components['schemas']['IssuedLotRow'];
export type TransferTargets = components['schemas']['WorkOrderTransferTargets'];
export type TransferTarget = TransferTargets['items'][number];
export type CloseAdjustment = components['schemas']['WorkOrderCloseAdjustment'];
type WorkOrder = components['schemas']['WorkOrder'];

const round = (value: number): number => Number(value.toFixed(6));

/** 이 W/O 가 가진 양 = 출고 + 이관 받은 양 − 이관한 양(서버 `heldQty` 와 같은 셈). */
const heldOf = (lot: IssuedLotRow): number =>
  lot.issuedQty + lot.transferredInQty - lot.transferredOutQty;

/** 현장 반납 가능 양 = 가진 양 − 현장 반납 − 폐기(창고 반납과는 큰 쪽만 세므로 창고 반납은 빼지 않는다 · I-1). */
export const returnableOf = (lot: IssuedLotRow): number =>
  Math.max(0, round(heldOf(lot) - lot.fieldReturnQty - lot.scrappedQty));

/**
 * 이 W/O 가 가진 자재 LOT — 출고됐거나 다른 W/O 에서 이관 받은 것. 채움만 있는 LOT 은 현장 반납 · 이관 대상이 아니다.
 * 나중에 나간(이관 받은) LOT 이 위.
 */
export const issuedLotsOf = <Row extends IssuedLotRow>(rows: readonly Row[]): Row[] =>
  rows
    .filter((row) => row.issuedQty + row.transferredInQty > 0)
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

/**
 * 이관할 수 있는 LOT 인가 — 남은 양이 있고 아직 이관하지 않았다. LOT 하나는 한 곳으로만 이관한다(서버 409
 * `ALREADY_TRANSFERRED`) — 다시 이관하려면 앞 이관을 취소한다.
 */
export const canTransfer = (lot: IssuedLotRow): boolean =>
  lot.remainingQty > 0 && lot.transferredOutQty === 0;

/**
 * 이관할 수량 칸의 처음 값 — 서버가 준 「계산상 남는 양」(`surplusQty`). 상한은 그 LOT 의 남은 양이라 넘으면 남은 양으로
 * 줄인다. 남는 양을 모르거나(환산 불가) 0 이면 비워 두고 작업자가 적는다.
 */
export const defaultTransferQtyText = (surplusQty: number | null, remainingQty: number): string => {
  if (surplusQty === null || surplusQty <= 0) return '';
  return String(round(Math.min(surplusQty, remainingQty)));
};

/** 이 W/O 의 살아 있는 이관 한 줄 — 이관한 것(`out`)과 이관 받은 것(`in`). */
export interface TransferLine {
  adjustmentId: number;
  lotNo: string;
  qty: number;
  uomCode: string;
  direction: 'out' | 'in';
  /** 상대 W/O 번호 — 이관한 것이면 받은 W/O, 이관 받은 것이면 보낸 W/O. */
  otherWorkOrderNo: string;
  /** 이 단말이 등록한 이관인가 — 그런 것만 이 화면에서 취소한다(서버도 자기 단말 것만 받는다). */
  mine: boolean;
}

/**
 * 조정 기록에서 이 W/O 의 살아 있는 이관을 추린다. 받은 이관은 `toWorkOrderId` 가 이 W/O 다(방향 칸은 없다).
 * 취소 단추는 이 W/O 가 이관한 것 가운데 이 단말이 등록한 줄에만 둔다 — 기록의 단말 코드가 이 단말 코드와 같다.
 */
export const transferLinesOf = (
  records: readonly CloseAdjustment[],
  workOrderId: number,
  terminalCode: string | null,
): TransferLine[] =>
  records
    .filter((record) => record.kind === 'TRANSFER' && record.cancelledAt === undefined)
    .map((record) => {
      const direction = record.toWorkOrderId === workOrderId ? 'in' : 'out';
      return {
        adjustmentId: record.adjustmentId,
        lotNo: record.lotNo,
        qty: record.qty ?? 0,
        uomCode: record.uomCode ?? '',
        direction,
        otherWorkOrderNo: (direction === 'in' ? record.workOrderNo : record.toWorkOrderNo) ?? '',
        mine:
          direction === 'out' &&
          terminalCode !== null &&
          record.terminalKindCode === 'POP' &&
          record.terminalCode === terminalCode,
      };
    });
