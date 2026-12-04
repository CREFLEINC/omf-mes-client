import type { AdjustedLotLabel } from './adjusted-lots';

/** 시험 전용 수량 변경 LOT(합성값). 런타임 코드는 이 모듈을 참조하지 않는다. */
export const adjustedLot = (overrides: Partial<AdjustedLotLabel> = {}): AdjustedLotLabel => ({
  lotId: 8101,
  lotNo: 'SYN-ADJ-M-0001',
  lotTypeCode: 'MATERIAL',
  documentTypeCode: 'MATERIAL_LOT_LABEL',
  item: { itemId: 8201, itemCode: 'SYN-ITEM-M', itemName: '합성 자재' },
  qty: 480,
  previousQty: 500,
  uomCode: 'EA',
  locationCode: 'A-01-01',
  adjustment: {
    inventoryAdjustmentNo: 'IA-SYN-0001',
    reasonCode: 'DAMAGED',
    reasonName: '운반 파손',
    fromCount: false,
    adjustedAt: '2026-12-01T01:00:00Z',
  },
  supplier: { supplierCode: 'SUP-SYN', supplierName: '합성 공급사' },
  workOrderNo: null,
  labelIssue: null,
  ...overrides,
});

export const PRINTED_ISSUE: NonNullable<AdjustedLotLabel['labelIssue']> = {
  lastIssueSeq: 2,
  lastPrintOutcomeCode: 'SUCCEEDED',
  lastIssuedAt: '2026-12-01T03:30:00Z',
};
