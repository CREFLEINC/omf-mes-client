import type { components } from '@omf-mes/api-client';

export type IssuedLotRow = components['schemas']['IssuedLotRow'];
export type TransferTargets = components['schemas']['WorkOrderTransferTargets'];
export type TransferTarget = TransferTargets['items'][number];
export type CloseAdjustment = components['schemas']['WorkOrderCloseAdjustment'];
type WorkOrder = components['schemas']['WorkOrder'];

const round = (value: number): number => Number(value.toFixed(6));

const heldOf = (lot: IssuedLotRow): number =>
  lot.issuedQty + lot.transferredInQty - lot.transferredOutQty;

// 재공에서 바로 투입받은 생산 LOT 만 되돌림으로 처리한다 — 서버가 그 LOT 에만 productionLotReturnableQty 를 싣는다.
// 창고에서 출고받은 생산 LOT(반제품)은 자재 LOT 처럼 반납·폐기·이관한다(omf-all-around#513).
export const isInProcessProductionLot = (lot: IssuedLotRow): boolean =>
  lot.lotTypeCode === 'PRODUCTION' && lot.productionLotReturnableQty !== undefined;

export const lotReturnableOf = (lot: IssuedLotRow): number =>
  Math.max(0, lot.productionLotReturnableQty ?? 0);

export type LotReturnDestination = 'IN_PROCESS' | 'WAREHOUSE';

export const lotReturnDestinationOf = (lot: IssuedLotRow): LotReturnDestination =>
  lot.returnWarehouse === undefined ? 'IN_PROCESS' : (lot.returnDestinationDefault ?? 'IN_PROCESS');

export const returnableOf = (lot: IssuedLotRow): number =>
  isInProcessProductionLot(lot)
    ? lotReturnableOf(lot)
    : Math.max(0, round(heldOf(lot) - lot.fieldReturnQty - lot.scrappedQty));

export const issuedLotsOf = <Row extends IssuedLotRow>(rows: readonly Row[]): Row[] =>
  rows
    .filter((row) => row.issuedQty + row.transferredInQty > 0)
    .sort((left, right) => {
      const l = left.lastIssuedAt === undefined ? 0 : Date.parse(left.lastIssuedAt);
      const r = right.lastIssuedAt === undefined ? 0 : Date.parse(right.lastIssuedAt);
      return r - l;
    });

export const findIssuedLot = (rows: readonly IssuedLotRow[], lotNo: string): IssuedLotRow | null =>
  issuedLotsOf(rows).find((row) => row.lotNo === lotNo.trim()) ?? null;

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

export const workOrderStateOf = (workOrder: WorkOrder): FieldReturnWorkOrderState => {
  if (workOrder.finalizedAt !== undefined && workOrder.finalizedAt !== null) return 'finalized';
  return workOrder.statusCode === 'CLOSED' ? 'notFinalized' : 'open';
};

export const canTransfer = (lot: IssuedLotRow): boolean =>
  !isInProcessProductionLot(lot) && lot.remainingQty > 0 && lot.transferredOutQty === 0;

export const defaultTransferQtyText = (surplusQty: number | null, remainingQty: number): string => {
  if (surplusQty === null || surplusQty <= 0) return '';
  return String(round(Math.min(surplusQty, remainingQty)));
};

export interface TransferLine {
  adjustmentId: number;
  lotNo: string;
  qty: number;
  uomCode: string;
  direction: 'out' | 'in';
  otherWorkOrderNo: string;
  mine: boolean;
}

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
