import type { ExcessCandidate, UnallocatedLine } from './excess-types';
import type {
  InboundLotProgress,
  InboundScheduleLine,
  InboundStageCounts,
  PurchaseOrderSummary,
} from './types';

export const shiftDate = (today: string, days: number): string => {
  const [year = 0, month = 1, day = 1] = today.split('-').map(Number);

  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
};

const BASE_LINE: InboundScheduleLine = {
  purchaseOrderId: 7101,
  purchaseOrderNo: 'SAMPLE-PO-0001',
  erpPurchaseOrderNo: 'SAMPLE-ERP-0001',
  supplierId: 8101,
  plantId: 8201,
  orderDate: '2026-10-01',
  expectedReceiptDate: '2026-10-10',
  purchaseOrderStatusCode: 'CONFIRMED',
  purchaseOrderLineId: 7301,
  lineNo: 1,
  itemId: 8301,
  uomId: 8501,
  itemCode: 'SAMPLE-ITEM-01',
  itemName: '합성 품목 가',
  supplierCode: 'SAMPLE-SUP-01',
  supplierName: '합성 공급사 가',
  uomCode: 'SAMPLE-EA',
  uomName: '합성 단위 개',
  orderedQty: 100,
  receivedQty: 0,
  remainingQty: 100,
  toleranceOverQty: 0,
  toleranceUnderQty: 0,
  erpStorageLocationCode: 'SAMPLE-SL1',
  cancelledAt: null,
  erpCustomsClearanceNo: null,
  erpCustomsClearanceSeq: null,
  erpCustomsClearanceFetchedAt: null,
  receiptStatusCode: 'NOT_STARTED',
  receivingInboundLots: [],
};

export const scheduleLine = (
  overrides: Partial<InboundScheduleLine> = {},
): InboundScheduleLine => ({
  ...BASE_LINE,
  ...overrides,
});

export const scheduleFixtures = (today: string): InboundScheduleLine[] => [
  scheduleLine({ expectedReceiptDate: shiftDate(today, -1) }),
  scheduleLine({
    purchaseOrderId: 7102,
    purchaseOrderNo: 'SAMPLE-PO-0002',
    erpPurchaseOrderNo: null,
    supplierId: 8102,
    expectedReceiptDate: today,
    purchaseOrderLineId: 7302,
    lineNo: 2,
    itemId: 8302,
    orderedQty: 50,
    receivedQty: 20,
    remainingQty: 30,
    erpStorageLocationCode: null,
    receiptStatusCode: 'PARTIAL',
  }),
  scheduleLine({
    purchaseOrderId: 7103,
    purchaseOrderNo: 'SAMPLE-PO-0003',
    erpPurchaseOrderNo: 'SAMPLE-ERP-0003',
    expectedReceiptDate: shiftDate(today, -1),
    purchaseOrderLineId: 7303,
    orderedQty: 40,
    remainingQty: 0,
    cancelledAt: '2026-10-05T03:00:00.000Z',
    receiptStatusCode: 'CANCELLED',
  }),
  scheduleLine({
    purchaseOrderId: 7104,
    purchaseOrderNo: 'SAMPLE-PO-0004',
    erpPurchaseOrderNo: null,
    expectedReceiptDate: null,
    purchaseOrderLineId: 7304,
    orderedQty: 10,
    receivedQty: 12,
    remainingQty: 0,
    erpStorageLocationCode: 'SAMPLE-SL9',
    receiptStatusCode: 'COMPLETED',
  }),
];

const BASE_ORDER: PurchaseOrderSummary = {
  purchaseOrderId: 7101,
  purchaseOrderNo: 'SAMPLE-PO-0001',
  erpPurchaseOrderNo: 'SAMPLE-ERP-0001',
  supplierId: 8101,
  businessUnitId: 8401,
  plantId: 8201,
  orderDate: '2026-10-01',
  expectedReceiptDate: '2026-10-10',
  statusCode: 'CONFIRMED',
  erpOrderTypeCode: null,
  erpPurchaseGroupCode: null,
  erpIoTypeCode: null,
  supplierCode: 'SAMPLE-SUP-01',
  supplierName: '합성 공급사 가',
  lineCount: 2,
  openLineCount: 2,
  matchedLineCount: null,
  uomId: 8501,
  uomCode: 'SAMPLE-EA',
  orderedQtyTotal: 150,
  receivedQtyTotal: 0,
  remainingQtyTotal: 150,
  receiptStatusCode: 'NOT_STARTED',
  inboundStageCounts: {},
};

export const orderSummary = (
  overrides: Partial<PurchaseOrderSummary> = {},
): PurchaseOrderSummary => ({ ...BASE_ORDER, ...overrides });

export const orderFixtures = (today: string): PurchaseOrderSummary[] => [
  orderSummary({ expectedReceiptDate: shiftDate(today, -1) }),
  orderSummary({
    purchaseOrderId: 7102,
    purchaseOrderNo: 'SAMPLE-PO-0002',
    erpPurchaseOrderNo: null,
    supplierId: 8103,
    supplierCode: 'SAMPLE-SUP-03',
    supplierName: '합성 공급사 다',
    expectedReceiptDate: today,
    lineCount: 3,
    openLineCount: 1,
    orderedQtyTotal: 50,
    receivedQtyTotal: 20,
    remainingQtyTotal: 30,
    receiptStatusCode: 'PARTIAL',
  }),
  orderSummary({
    purchaseOrderId: 7103,
    purchaseOrderNo: 'SAMPLE-PO-0003',
    expectedReceiptDate: shiftDate(today, -1),
    lineCount: 1,
    openLineCount: 0,
    remainingQtyTotal: 0,
    receiptStatusCode: 'CANCELLED',
  }),
  orderSummary({
    purchaseOrderId: 7104,
    purchaseOrderNo: 'SAMPLE-PO-0004',
    expectedReceiptDate: null,
    openLineCount: 0,
    uomId: null,
    uomCode: null,
    orderedQtyTotal: null,
    receivedQtyTotal: null,
    remainingQtyTotal: null,
    receiptStatusCode: 'COMPLETED',
  }),
];

export const partnerFixtures = [
  { partnerId: 8101, partnerCode: 'SAMPLE-SUP-01', partnerName: '합성 공급사 가', isActive: true },
  { partnerId: 8103, partnerCode: 'SAMPLE-SUP-03', partnerName: '합성 공급사 다', isActive: false },
];

export const plantFixtures = [
  { plantId: 8201, plantCode: 'SAMPLE-PLT-01', plantName: '합성 공장 가', isActive: true },
  { plantId: 8202, plantCode: 'SAMPLE-PLT-02', plantName: '합성 공장 나', isActive: true },
];

export const itemDetailFixtures: Record<number, { item: Record<string, unknown> }> = {
  8301: { item: { itemId: 8301, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가' } },
};

export const storageLocationFixtures = [
  { code: 'SAMPLE-SL1', codeName: '합성 자재창고', isActive: true },
];

const BASE_EXCESS: UnallocatedLine = {
  inboundReceiptLineId: 9411,
  lineNo: 1,
  inboundReceiptId: 9401,
  inboundReceiptNo: 'SAMPLE-IR-0001',
  receiptDatetime: '2026-10-20T02:00:00.000Z',
  exceptionTypeCode: null,
  receivedQty: 130,
  unallocatedQty: 30,
  plantId: 8201,
  supplierId: 8101,
  supplierCode: 'SAMPLE-SUP-01',
  supplierName: '합성 공급사 가',
  itemId: 8301,
  itemCode: 'SAMPLE-ITEM-01',
  itemName: '합성 품목 가',
  uomId: 8501,
  uomCode: 'SAMPLE-EA',
  lotId: 9601,
  lotNo: 'SAMPLE-LOT-0001',
  allocations: [
    {
      inboundReceiptPoAllocationId: 9701,
      inboundReceiptLineId: 9411,
      allocatedQty: 100,
      allocatedAt: '2026-10-20T02:00:00.000Z',
      orderLine: {
        purchaseOrderLineId: 7399,
        purchaseOrderId: 7199,
        purchaseOrderNo: 'SAMPLE-PO-0099',
        erpPurchaseOrderNo: null,
        lineNo: 1,
      },
    },
  ],
};

export const excessFixture = (overrides: Partial<UnallocatedLine> = {}): UnallocatedLine => ({
  ...BASE_EXCESS,
  ...overrides,
});

export const candidateFixture = (overrides: Partial<ExcessCandidate> = {}): ExcessCandidate => ({
  purchaseOrderLineId: 7301,
  purchaseOrderId: 7101,
  purchaseOrderNo: 'SAMPLE-PO-0001',
  erpPurchaseOrderNo: 'SAMPLE-ERP-0001',
  lineNo: 1,
  orderDate: '2026-10-01',
  expectedReceiptDate: '2026-10-10',
  orderedQty: 100,
  receivedQty: 0,
  roomQty: 100,
  exactMatch: false,
  ...overrides,
});

const BASE_LOT: InboundLotProgress = {
  purchaseOrderLineId: 7301,
  inboundReceiptId: 7501,
  inboundReceiptNo: 'SAMPLE-IR-0001',
  inboundReceiptLineId: 7601,
  receiptDatetime: '2026-10-20T09:30:00+09:00',
  lotId: 7701,
  lotNo: 'SAMPLE|LOT|0001',
  receivedQty: 60,
  allocatedQty: 60,
  receivableQty: 60,
  uomCode: 'SAMPLE-EA',
  lotStatusCode: 'INSPECTION_PENDING',
  stageCode: 'INSPECTION_REQUESTED',
  nextActionCode: null,
  blockedReasons: [],
  inspection: {
    inspectionRequestId: 7801,
    inspectionRequestNo: 'SAMPLE-IQ-0001',
    statusCode: 'REQUESTED',
    requestedAt: '2026-10-20T09:30:00+09:00',
    judgmentCode: null,
    judgedAt: null,
  },
  goodsReceipt: null,
  putaway: null,
  putawayModeCode: null,
  putawayLocation: null,
  inboundLotId: null,
  inboundLotNo: null,
  package: null,
};

export const lotProgress = (overrides: Partial<InboundLotProgress> = {}): InboundLotProgress => ({
  ...BASE_LOT,
  allocatedQty: overrides.receivedQty ?? BASE_LOT.receivedQty,
  ...overrides,
});

export const progressFixtures: InboundLotProgress[] = [
  lotProgress({
    lotId: 7703,
    lotNo: 'SAMPLE|LOT|0003',
    inboundReceiptLineId: 7603,
    receiptDatetime: '2026-10-21T10:00:00+09:00',
    receivedQty: 20,
    receivableQty: 20,
    lotStatusCode: 'NORMAL',
    stageCode: 'RECEIPT_READY',
    nextActionCode: 'POST_RECEIPT',
    inspection: {
      inspectionRequestId: 7803,
      inspectionRequestNo: 'SAMPLE-IQ-0003',
      statusCode: 'COMPLETED',
      requestedAt: '2026-10-21T10:00:00+09:00',
      judgmentCode: 'ACCEPTED',
      judgedAt: '2026-10-21T15:00:00+09:00',
    },
  }),
  lotProgress(),
  lotProgress({
    lotId: 7702,
    lotNo: 'SAMPLE|LOT|0002',
    inboundReceiptLineId: 7602,
    receiptDatetime: '2026-10-20T09:30:00+09:00',
    receivedQty: 10,
    receivableQty: 10,
    lotStatusCode: 'NORMAL',
    stageCode: 'INSPECTION_REQUIRED',
    nextActionCode: null,
    inspection: null,
  }),
  lotProgress({
    lotId: 7704,
    lotNo: 'SAMPLE|LOT|0004',
    inboundReceiptLineId: 7604,
    receiptDatetime: '2026-10-19T08:00:00+09:00',
    receivedQty: 10,
    receivableQty: 0,
    lotStatusCode: 'NORMAL',
    stageCode: 'COMPLETED',
    nextActionCode: null,
    inspection: null,
    goodsReceipt: {
      goodsReceiptId: 7811,
      goodsReceiptNo: 'SAMPLE-GR-0001',
      receiptDatetime: '2026-10-19T11:00:00+09:00',
      statusCode: 'POSTED',
    },
    putaway: {
      putawayTaskId: 7821,
      putawayTaskNo: 'SAMPLE-PT-0001',
      statusCode: 'COMPLETED',
      locationCode: 'SAMPLE-A-01',
      locationName: '합성 위치 가',
      locationAliasName: null,
      completedAt: '2026-10-19T13:00:00+09:00',
    },
  }),
  lotProgress({
    purchaseOrderLineId: 7302,
    lotId: 7705,
    lotNo: 'SAMPLE|LOT|0005',
    inboundReceiptLineId: 7605,
    receiptDatetime: '2026-10-20T14:00:00+09:00',
    receivedQty: 20,
    receivableQty: 20,
    lotStatusCode: 'INSPECTION_PENDING',
    stageCode: 'INSPECTION_HELD',
    nextActionCode: null,
    blockedReasons: [{ code: 'SAMPLE-HOLD', name: '합성 보류 사유' }],
    inspection: {
      inspectionRequestId: 7805,
      inspectionRequestNo: 'SAMPLE-IQ-0005',
      statusCode: 'IN_PROGRESS',
      requestedAt: '2026-10-20T14:00:00+09:00',
      judgmentCode: 'HELD',
      judgedAt: '2026-10-21T09:00:00+09:00',
    },
  }),
];

export const labelPendingProgress = (
  overrides: Partial<InboundLotProgress> = {},
): InboundLotProgress =>
  lotProgress({
    inboundReceiptId: 7506,
    inboundReceiptNo: 'SAMPLE-IR-0006',
    inboundReceiptLineId: 7606,
    receiptDatetime: '2026-10-22T08:00:00+09:00',
    lotId: null,
    lotNo: null,
    receivedQty: 30,
    receivableQty: null,
    lotStatusCode: null,
    stageCode: 'LABEL_PENDING',
    nextActionCode: 'ISSUE_LABEL',
    inspection: null,
    ...overrides,
  });

export const stageCountsFixture: InboundStageCounts = {
  INSPECTION: 4,
  HELD: 2,
  RECEIPT: 5,
  PUTAWAY: 3,
};
