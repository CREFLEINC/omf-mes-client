import type { components, paths } from '@omf-mes/api-client';

import { exactQty } from './qty';

type UnallocatedGet = paths['/logistics/inbound-unallocated']['get'];
type CandidatesGet =
  paths['/logistics/inbound-receipt-lines/{inboundReceiptLineId}/allocation-candidates']['get'];

export type OrderLineRef = components['schemas']['InboundAllocationOrderLine'];

export type InboundAllocation = components['schemas']['InboundAllocation'];

export type UnallocatedLine = components['schemas']['InboundUnallocatedLine'];

export type UnallocatedListResult = UnallocatedGet['responses'][200]['content']['application/json'];

export type UnallocatedQuery = NonNullable<UnallocatedGet['parameters']['query']>;

export type ExcessCandidate = components['schemas']['InboundAllocationCandidate'];

export type ExcessCandidateListResult =
  CandidatesGet['responses'][200]['content']['application/json'];

export const NO_ORDER_EXCEPTION_TYPES: readonly string[] = ['CUSTOMER_SUPPLY', 'FREE_SAMPLE'];

export type ExcessLot = components['schemas']['InboundLot'];

export type ExcessLotCandidate = components['schemas']['InboundLotAllocationCandidate'];

export type ExcessSource = 'lot' | 'line';

export interface ExcessOrderLine {
  purchaseOrderLineId: number;
  purchaseOrderNo: string;
  lineNo: number;
  qty: number;
}

export interface ExcessRow {
  key: string;
  source: ExcessSource;
  id: number;
  docNo: string;
  receiptNo: string | null;
  lineNo: number | null;
  receiptDate: string | null;
  receiptDatetime: string | null;
  plantId: number;
  supplierId: number;
  supplierCode: string;
  supplierName: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  uomId: number | null;
  uomCode: string;
  unallocatedQty: number;
  lotNo: string | null;
  lotCount: number | null;
  allocations: ExcessOrderLine[];
  versionNo: number | null;
}

export interface ExcessCandidateRow {
  purchaseOrderLineId: number;
  purchaseOrderId: number | null;
  purchaseOrderNo: string;
  lineNo: number;
  orderDate: string;
  expectedReceiptDate: string | null;
  orderedQty: number;
  receivedQty: number;
  roomQty: number;
  exactMatch: boolean;
  openedAfterClose: boolean;
}

export const excessKeyOf = (source: ExcessSource, id: number): string => `${source}:${String(id)}`;

export const rowOfLine = (line: UnallocatedLine): ExcessRow => ({
  key: excessKeyOf('line', line.inboundReceiptLineId),
  source: 'line',
  id: line.inboundReceiptLineId,
  docNo: line.inboundReceiptNo,
  receiptNo: line.inboundReceiptNo,
  lineNo: line.lineNo,
  receiptDate: null,
  receiptDatetime: line.receiptDatetime,
  plantId: line.plantId,
  supplierId: line.supplierId,
  supplierCode: line.supplierCode,
  supplierName: line.supplierName,
  itemId: line.itemId,
  itemCode: line.itemCode,
  itemName: line.itemName,
  uomId: line.uomId,
  uomCode: line.uomCode,
  unallocatedQty: line.unallocatedQty,
  lotNo: line.lotNo,
  lotCount: null,
  allocations: line.allocations.map((allocation) => ({
    purchaseOrderLineId: allocation.orderLine.purchaseOrderLineId,
    purchaseOrderNo: allocation.orderLine.purchaseOrderNo,
    lineNo: allocation.orderLine.lineNo,
    qty: allocation.allocatedQty,
  })),
  versionNo: null,
});

export const rowOfLot = (lot: ExcessLot): ExcessRow => ({
  key: excessKeyOf('lot', lot.inboundLotId),
  source: 'lot',
  id: lot.inboundLotId,
  docNo: lot.inboundLotNo,
  receiptNo: lot.inboundReceiptNo,
  lineNo: null,
  receiptDate: lot.receivingDate,
  receiptDatetime: null,
  plantId: lot.plantId,
  supplierId: lot.supplierId,
  supplierCode: lot.supplierCode,
  supplierName: lot.supplierName,
  itemId: lot.itemId,
  itemCode: lot.itemCode,
  itemName: lot.itemName,
  uomId: null,
  uomCode: lot.uomCode,
  unallocatedQty: lot.unallocatedQty,
  lotNo: null,
  lotCount: lot.lotCount,
  allocations: lot.poAllocations.map((allocation) => ({
    purchaseOrderLineId: allocation.purchaseOrderLineId,
    purchaseOrderNo: allocation.purchaseOrderNo,
    lineNo: allocation.lineNo,
    qty: allocation.qty,
  })),
  versionNo: lot.versionNo,
});

export const isLinkableLot = (lot: ExcessLot): boolean =>
  lot.statusCode === 'RECEIVED' && lot.erpSendModeCode === 'ON_FINALIZE' && lot.unallocatedQty > 0;

export const candidateOfLine = (candidate: ExcessCandidate): ExcessCandidateRow => ({
  purchaseOrderLineId: candidate.purchaseOrderLineId,
  purchaseOrderId: candidate.purchaseOrderId,
  purchaseOrderNo: candidate.purchaseOrderNo,
  lineNo: candidate.lineNo,
  orderDate: candidate.orderDate,
  expectedReceiptDate: candidate.expectedReceiptDate,
  orderedQty: candidate.orderedQty,
  receivedQty: candidate.receivedQty,
  roomQty: candidate.roomQty,
  exactMatch: candidate.exactMatch,
  openedAfterClose: false,
});

export const candidateOfLot = (
  candidate: ExcessLotCandidate,
  unallocatedQty: number,
): ExcessCandidateRow => {
  const roomQty = Math.max(
    0,
    exactQty((to) => to(candidate.maxQty) - to(candidate.thisLotQty)),
  );
  const openQty = exactQty(
    (to) => to(candidate.orderedQty) - to(candidate.receivedQty) + to(candidate.thisLotQty),
  );

  return {
    purchaseOrderLineId: candidate.purchaseOrderLineId,
    purchaseOrderId: candidate.purchaseOrderId,
    purchaseOrderNo: candidate.purchaseOrderNo,
    lineNo: candidate.lineNo,
    orderDate: candidate.orderDate,
    expectedReceiptDate: null,
    orderedQty: candidate.orderedQty,
    receivedQty: candidate.receivedQty,
    roomQty,
    exactMatch: openQty === unallocatedQty,
    openedAfterClose: candidate.openedAfterReceiptClose,
  };
};

export const linkQtyOf = (row: ExcessRow, candidate: ExcessCandidateRow): number =>
  Math.min(row.unallocatedQty, candidate.roomQty);
