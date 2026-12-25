import type { DemandWorkOrder } from '@omf-mes/api-client';

import type { SplitMaterialLot } from './split-lots';

export const demandWorkOrder = (id: number, lineCode: string | null): DemandWorkOrder => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  planDate: '2026-11-18',
  plannedStartAt: null,
  productionLine:
    lineCode === null
      ? null
      : { productionLineId: id, lineCode, lineName: `합성 ${lineCode}`, nameVi: null },
  item: null,
});

export const splitLot = (overrides: Partial<SplitMaterialLot> = {}): SplitMaterialLot => ({
  rowKind: 'SPLIT',
  lotId: 7101,
  lotNo: 'SYN-ITEM-A|300|261117|100330|0001-S1',
  statusCode: 'NORMAL',
  lifecycleStatusCode: 'ACTIVE',
  item: { itemId: 7201, itemCode: 'SYN-ITEM-A', itemName: '합성 커넥터 하우징' },
  uomId: 7301,
  uomCode: 'EA',
  qty: 300,
  labelQtyChanged: false,
  supplier: { supplierId: 7401, supplierCode: '100330', supplierName: '합성 공급사' },
  parentLot: { lotId: 7100, lotNo: 'SYN-ITEM-A|1000|261117|100330|0001' },
  splitAt: '2026-11-17T01:40:00Z',
  goodsIssue: {
    goodsIssueId: 7501,
    goodsIssueNo: 'GI-SYN-0003',
    goodsIssueLineId: 7601,
    lineNo: 1,
  },
  destination: { warehouseCode: 'WH-P1', locationCode: 'S220-WIP', systemRoleCode: null },
  labelIssue: null,
  sourceWarehouse: { warehouseId: 31, warehouseCode: 'WH31', warehouseName: '자재 창고' },
  pickingOrder: null,
  location: null,
  ...overrides,
});

export const FAILED_ISSUE: NonNullable<SplitMaterialLot['labelIssue']> = {
  issueCount: 1,
  lastIssueSeq: 1,
  lastPrintOutcomeCode: 'FAILED',
  lastIssuedAt: '2026-11-17T02:21:00Z',
};

export const PRINTED_ISSUE: NonNullable<SplitMaterialLot['labelIssue']> = {
  issueCount: 1,
  lastIssueSeq: 1,
  lastPrintOutcomeCode: 'SUCCEEDED',
  lastIssuedAt: '2026-11-17T03:31:00Z',
};
