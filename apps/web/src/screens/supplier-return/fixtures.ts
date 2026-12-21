import type { IssueLineResponse, IssueResponse, ReceiptLineView, ReceiptView } from './types';

const BASE_RECEIPT: ReceiptView = {
  goodsReceiptId: 9001,
  goodsReceiptNo: 'GR-2026-900001',
  receiptTypeCode: 'SAMPLE_GR_TYPE_A',
  warehouseId: 9701,
  receiptDatetime: '2026-08-06T09:12:00+09:00',
  statusCode: 'SAMPLE_GR_STATUS_A',
};

export const goodsReceipt = (overrides: Partial<ReceiptView> = {}): ReceiptView => ({
  ...BASE_RECEIPT,
  ...overrides,
});

export const goodsReceiptFixtures: ReceiptView[] = [
  goodsReceipt(),
  goodsReceipt({
    goodsReceiptId: 9002,
    goodsReceiptNo: 'GR-2026-900002',
    receiptTypeCode: 'SAMPLE_GR_TYPE_B',
    warehouseId: 9702,
    statusCode: 'SAMPLE_GR_STATUS_B',
  }),
  goodsReceipt({
    goodsReceiptId: 9003,
    goodsReceiptNo: 'GR-2026-900003',
    warehouseId: 9799,
    receiptDatetime: '2026-08-07T10:05:00+09:00',
  }),
];

const BASE_LINE: ReceiptLineView = {
  goodsReceiptLineId: 9401,
  itemId: 9301,
  lotId: 9601,
  receiptQty: 100,
  uomId: 9501,
  destinationLocationId: 9801,
};

export const goodsReceiptLine = (overrides: Partial<ReceiptLineView> = {}): ReceiptLineView => ({
  ...BASE_LINE,
  ...overrides,
});

export const goodsReceiptLineFixtures: ReceiptLineView[] = [
  goodsReceiptLine(),
  goodsReceiptLine({
    goodsReceiptLineId: 9402,
    itemId: 9302,
    lotId: 9602,
    receiptQty: 12.5,
    destinationLocationId: 9802,
  }),
  goodsReceiptLine({
    goodsReceiptLineId: 9403,
    lotId: 9603,
    receiptQty: 0,
    uomId: 9599,
    destinationLocationId: 9899,
  }),
];

export const warehouseFixtures = [
  {
    warehouseId: 9701,
    warehouseCode: 'SAMPLE-WH-01',
    warehouseName: '합성 창고 가',
    isActive: true,
  },
  {
    warehouseId: 9702,
    warehouseCode: 'SAMPLE-WH-02',
    warehouseName: '합성 창고 나',
    isActive: false,
  },
];

export const itemFixtures = [
  { itemId: 9301, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 품목 가', isActive: true },
  { itemId: 9302, itemCode: 'SAMPLE-ITEM-02', itemName: '합성 품목 나', isActive: true },
];

export const uomFixtures = [
  { uomId: 9501, uomCode: 'SAMPLE-EA', uomName: '합성 단위 개', isActive: true },
];

export const lotFixtures = [
  { lotId: 9601, lotNo: 'LOT-2026-900010', itemId: 9301, held: false },
  { lotId: 9602, lotNo: 'LOT-2026-900011', itemId: 9302, held: true },
];

export const locationFixtures = [
  {
    locationId: 9801,
    warehouseId: 9701,
    locationCode: 'SAMPLE-LOC-A1',
    locationName: '합성 열 가1',
    isActive: true,
  },
  {
    locationId: 9802,
    warehouseId: 9701,
    locationCode: 'SAMPLE-LOC-A2',
    locationName: '합성 열 가2',
    isActive: true,
  },
];

export const balanceFixtures = [
  {
    groupBy: 'LOCATION' as const,
    warehouseId: 9701,
    itemId: 9301,
    lotId: 9601,
    locationId: 9801,
    ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
    onHandQty: 80,
    reservedQty: 60,
    pickedQty: 5,
    blockedQty: 5,
    inTransitQty: 0,
    availableQty: 10,
    uomId: 9501,
  },
  {
    groupBy: 'LOCATION' as const,
    warehouseId: 9701,
    itemId: 9301,
    lotId: 9601,
    locationId: 9801,
    ownershipTypeCode: 'SAMPLE_OWNERSHIP_B',
    onHandQty: 40,
    reservedQty: 35,
    pickedQty: 0,
    blockedQty: 0,
    inTransitQty: 0,
    availableQty: 5,
    uomId: 9501,
  },
  {
    groupBy: 'LOCATION' as const,
    warehouseId: 9701,
    itemId: 9301,
    lotId: 9603,
    locationId: 9801,
    ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
    onHandQty: 0,
    reservedQty: 0,
    pickedQty: 0,
    blockedQty: 0,
    inTransitQty: 0,
    availableQty: 0,
    uomId: 9599,
  },
];

export const ON_HAND_9601 = 120;

export const partnerFixtures = [
  {
    partnerId: 9901,
    partnerCode: 'SAMPLE-SUP-01',
    partnerName: '(주)합성부품',
    isActive: true,
  },
  {
    partnerId: 9902,
    partnerCode: 'SAMPLE-SUP-02',
    partnerName: '(주)합성소재',
    isActive: true,
  },
];

export const PARTNER_LABEL = 'SAMPLE-SUP-01 · (주)합성부품';

const BASE_ISSUE: IssueResponse = {
  goodsIssueId: 9951,
  goodsIssueNo: 'GI-2026-950001',
  issueTypeCode: 'SAMPLE_ISSUE_TYPE_A',
  sourceDocumentTypeCode: 'GOODS_RECEIPT',
  sourceDocumentId: 9001,
  sourceWarehouseId: 9701,
  destinationWarehouse: null,
  leadItem: null,
  itemCount: 1,
  lotCount: 1,
  issueRequestNo: null,
  workOrderNo: null,
  destinationTypeCode: 'PARTNER',
  destinationId: 9901,
  issuedAt: '2026-08-06T09:12:00+09:00',
  statusCode: 'SAMPLE_GI_STATUS_A',
  reasonCode: 'SAMPLE_REASON_A',
  replacementExpected: false,
  erpMessageQueued: true,
};

export const goodsIssue = (overrides: Partial<IssueResponse> = {}): IssueResponse => ({
  ...BASE_ISSUE,
  ...overrides,
});

export const goodsIssueLineFixtures: IssueLineResponse[] = [
  {
    goodsIssueLineId: 9451,
    goodsIssueId: 9951,
    lineNo: 1,
    itemId: 9301,
    lotId: 9601,
    lotNo: 'SYN-LOT-9601',
    issueQty: 30,
    uomId: 9501,
    sourceLocationId: 9801,
  },
  {
    goodsIssueLineId: 9452,
    goodsIssueId: 9951,
    lineNo: 2,
    itemId: 9302,
    lotId: 9602,
    lotNo: 'SYN-LOT-9602',
    issueQty: 5,
    uomId: 9501,
    sourceLocationId: 9802,
  },
];

export const INTERNAL_IDS = [
  '9001',
  '9002',
  '9003',
  '9301',
  '9302',
  '9401',
  '9402',
  '9403',
  '9501',
  '9599',
  '9601',
  '9602',
  '9603',
  '9701',
  '9702',
  '9799',
  '9801',
  '9802',
  '9899',
  '9901',
  '9902',
  '9951',
  '9451',
  '9452',
];
