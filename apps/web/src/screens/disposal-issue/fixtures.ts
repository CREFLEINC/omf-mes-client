import type {
  ApprovalRequestDetailResponse,
  ApprovalStepResponse,
  BalanceResponse,
  IssueLineView,
  IssueView,
  ReceiptLineView,
  ReceiptView,
  WarehouseResponse,
} from './types';

const BASE_RECEIPT: ReceiptView = {
  goodsReceiptId: 9001,
  goodsReceiptNo: 'GR-2026-900001',
  receiptTypeCode: 'SAMPLE_GR_TYPE_A',
  warehouseId: 9701,
  receiptDatetime: '2026-08-06T09:12:00+09:00',
  statusCode: 'SAMPLE_GR_STATUS_A',
};

const goodsReceipt = (overrides: Partial<ReceiptView> = {}): ReceiptView => ({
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

interface ReceiptResponseShape extends ReceiptView {
  plantId: number;
  sourceDocumentTypeCode: string;
  sourceDocumentId: number;
}

const toReceiptResponse = (view: ReceiptView): ReceiptResponseShape => ({
  ...view,
  plantId: 9101,
  sourceDocumentTypeCode: 'INBOUND_RECEIPT',
  sourceDocumentId: 9201,
});

export const goodsReceiptResponseFixtures = goodsReceiptFixtures.map(toReceiptResponse);

export const warehouseFixtures: Pick<
  WarehouseResponse,
  'warehouseId' | 'warehouseCode' | 'warehouseName' | 'warehouseTypeCode' | 'isActive'
>[] = [
  {
    warehouseId: 9701,
    warehouseCode: 'SAMPLE-WH-01',
    warehouseName: '합성 폐기창고 가',
    warehouseTypeCode: 'SAMPLE_WH_TYPE_A',
    isActive: true,
  },
  {
    warehouseId: 9702,
    warehouseCode: 'SAMPLE-WH-02',
    warehouseName: '합성 자재창고 나',
    warehouseTypeCode: 'SAMPLE_WH_TYPE_B',
    isActive: false,
  },
];

export const SAMPLE_DEFECT_WAREHOUSE_TYPE = 'SAMPLE_WH_TYPE_A';

export const receiptLineFixtures: ReceiptLineView[] = [
  {
    goodsReceiptLineId: 9401,
    itemId: 9301,
    lotId: 9601,
    receiptQty: 100,
    uomId: 9801,
    destinationLocationId: 9901,
  },
  {
    goodsReceiptLineId: 9402,
    itemId: 9301,
    lotId: 9602,
    receiptQty: 30,
    uomId: 9801,
    destinationLocationId: 9902,
  },
  {
    goodsReceiptLineId: 9403,
    itemId: 9302,
    lotId: 9603,
    receiptQty: 12,
    uomId: 9802,
    destinationLocationId: 9901,
  },
];

interface ReceiptLineResponseShape extends ReceiptLineView {
  goodsReceiptId: number;
  lineNo: number;
  qualityStatusCode: string;
  inventoryStatusCode: string;
  inventoryTransactionLineId: number | null;
}

export const receiptLineResponseFixtures: ReceiptLineResponseShape[] = receiptLineFixtures.map(
  (line, index) => ({
    ...line,
    goodsReceiptId: 9001,
    lineNo: index + 1,
    qualityStatusCode: 'SAMPLE_QUALITY_A',
    inventoryStatusCode: 'SAMPLE_INVENTORY_A',
    inventoryTransactionLineId: null,
  }),
);

export const itemFixtures = [
  { itemId: 9301, itemCode: 'SAMPLE-ITEM-01', itemName: '합성 자재 가', isActive: true },
  { itemId: 9302, itemCode: 'SAMPLE-ITEM-02', itemName: '합성 자재 나', isActive: false },
];

export const uomFixtures = [
  { uomId: 9801, uomCode: 'SAMPLE-UOM-EA', uomName: '합성 낱개', isActive: true },
  { uomId: 9802, uomCode: 'SAMPLE-UOM-BX', uomName: '합성 상자', isActive: true },
];

const lotFixturesByItem: Record<number, { lotId: number; lotNo: string; held?: boolean }[]> = {
  9301: [
    { lotId: 9601, lotNo: 'SAMPLE-LOT-0001' },
    { lotId: 9602, lotNo: 'SAMPLE-LOT-0002', held: true },
  ],
  9302: [{ lotId: 9603, lotNo: 'SAMPLE-LOT-0003' }],
};

export const lotFixtures = Object.values(lotFixturesByItem).flat();

export const locationFixtures = [
  { locationId: 9901, locationCode: 'SAMPLE-LOC-01', locationName: '합성 적치 가', isActive: true },
  { locationId: 9902, locationCode: 'SAMPLE-LOC-02', locationName: '합성 적치 나', isActive: true },
];

export const partnerFixtures = [
  { partnerId: 9561, partnerCode: 'SAMPLE-PT-01', partnerName: '합성 폐기업체 가', isActive: true },
  {
    partnerId: 9562,
    partnerCode: 'SAMPLE-PT-02',
    partnerName: '합성 폐기업체 나',
    isActive: false,
  },
];

export const PARTNER_LABEL = 'SAMPLE-PT-01 · 합성 폐기업체 가';

export const SAMPLE_PARTNER_ROLE = 'OTHER';

const balanceResponseFixturesByItem: Record<number, BalanceResponse[]> = {
  9301: [
    {
      groupBy: 'LOT',
      itemId: 9301,
      lotId: 9601,
      warehouseId: 9701,
      ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
      onHandQty: 80,
      reservedQty: 10,
      pickedQty: 5,
      blockedQty: 25,
      availableQty: 40,
      uomId: 9801,
    },
    {
      groupBy: 'LOT',
      itemId: 9301,
      lotId: 9602,
      warehouseId: 9701,
      ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
      onHandQty: 0,
      reservedQty: 0,
      pickedQty: 0,
      blockedQty: 0,
      availableQty: 0,
      uomId: 9801,
    },
  ] as BalanceResponse[],
  9302: [
    {
      groupBy: 'LOT',
      itemId: 9302,
      lotId: 9603,
      warehouseId: 9701,
      ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
      onHandQty: 12,
      reservedQty: 0,
      pickedQty: 0,
      blockedQty: 6,
      availableQty: 6,
      uomId: 9802,
    },
  ] as BalanceResponse[],
};

export const balancesOfLot = (lotId: number): BalanceResponse[] =>
  Object.values(balanceResponseFixturesByItem)
    .flat()
    .filter((balance) => balance.lotId === lotId);

export const goodsIssueFixtures: IssueView[] = [
  {
    goodsIssueId: 9501,
    goodsIssueNo: 'GI-2026-950001',
    issueTypeCode: 'SAMPLE_GI_TYPE_A',
    sourceWarehouseId: 9701,
    issuedAt: '2026-08-08T14:20:00+09:00',
    statusCode: 'SAMPLE_GI_STATUS_A',
    reasonCode: 'SAMPLE_GI_REASON_A',
    destinationTypeCode: 'DISPOSAL_SITE',
    destinationId: 9561,
    approvalRequestId: 9521,
    erpMessageQueued: true,
  },
  {
    goodsIssueId: 9502,
    goodsIssueNo: 'GI-2026-950002',
    issueTypeCode: 'SAMPLE_GI_TYPE_A',
    sourceWarehouseId: 9702,
    issuedAt: '2026-08-09T10:05:00+09:00',
    statusCode: 'SAMPLE_GI_STATUS_B',
    reasonCode: null,
    destinationTypeCode: null,
    destinationId: null,
    approvalRequestId: null,
    erpMessageQueued: null,
  },
  {
    goodsIssueId: 9503,
    goodsIssueNo: 'GI-2026-950003',
    issueTypeCode: 'SAMPLE_GI_TYPE_A',
    sourceWarehouseId: 9799,
    issuedAt: '2026-08-10T08:40:00+09:00',
    statusCode: 'SAMPLE_GI_STATUS_A',
    reasonCode: 'SAMPLE_GI_REASON_B',
    destinationTypeCode: 'DISPOSAL_SITE',
    destinationId: 9563,
    approvalRequestId: 9522,
    erpMessageQueued: false,
  },
];

export const goodsIssueResponseFixtures = goodsIssueFixtures.map((view) => ({
  ...view,
  sourceDocumentTypeCode: 'INBOUND_RECEIPT',
  sourceDocumentId: 9001,
  replacementExpected: false,
  ...(view.reasonCode === null ? { reasonCode: undefined } : {}),
  ...(view.destinationTypeCode === null
    ? { destinationTypeCode: undefined, destinationId: undefined }
    : {}),
  ...(view.approvalRequestId === null ? { approvalRequestId: undefined } : {}),
  ...(view.erpMessageQueued === null ? { erpMessageQueued: undefined } : {}),
}));

export const goodsIssueLineFixtures: IssueLineView[] = [
  {
    goodsIssueLineId: 9511,
    itemId: 9301,
    lotId: 9601,
    issueQty: 40,
    uomId: 9801,
    sourceLocationId: 9901,
    inventoryTransactionLineId: 9531,
  },
  {
    goodsIssueLineId: 9512,
    itemId: 9302,
    lotId: 9603,
    issueQty: 5,
    uomId: 9802,
    sourceLocationId: 9902,
    inventoryTransactionLineId: null,
  },
];

export const goodsIssueLineResponseFixtures = goodsIssueLineFixtures.map((line, index) => ({
  ...line,
  goodsIssueId: 9501,
  lineNo: index + 1,
  pickingLineId: null,
}));

const approvalStep = (overrides: Partial<ApprovalStepResponse> = {}): ApprovalStepResponse => ({
  stepNo: 1,
  approverId: 9551,
  approverName: '합성 승인자 가',
  decisionCode: 'APPROVED',
  decisionAt: '2026-08-08T15:02:00+09:00',
  decisionComment: '합성 결재 의견',
  isMine: false,
  isCurrent: false,
  ...overrides,
});

export const approvalRequestDetailFixture: ApprovalRequestDetailResponse = {
  request: {
    approvalRequestId: 9521,
    approvalRequestNo: 'AP-2026-800001',
    approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
    requestedBy: 9541,
    requestedByName: '합성 상신자 가',
    requestedAt: '2026-08-08T14:35:00+09:00',
    statusCode: 'SAMPLE_AP_STATUS_A',
    reason: '합성 폐기 사유 첫 줄\n\n둘째 문단 — 근거를 적는 자리',
    target: {
      targetTypeCode: 'GOODS_ISSUE',
      targetId: 9501,
      displayName: '합성 대상 문서',
      openable: false,
    },
    currentStepNo: 4,
    totalStepNo: 4,
    isMyTurn: false,
  },
  steps: [
    approvalStep(),
    approvalStep({
      stepNo: 4,
      approverId: 9552,
      approverName: '',
      decisionCode: null,
      decisionAt: null,
      decisionComment: null,
      isCurrent: true,
    }),
  ],
};

export const contradictoryApprovalDetailFixture: ApprovalRequestDetailResponse = {
  request: {
    ...approvalRequestDetailFixture.request,
    currentStepNo: 3,
    totalStepNo: 3,
  },
  steps: [approvalStep({ stepNo: 1, isCurrent: true })],
};

export const SAMPLE_REJECTION_DECISION = 'REJECTED';

export const SAMPLE_APPROVED_STATUS = 'SAMPLE_AP_STATUS_A';

export const INTERNAL_IDS = [
  '9001',
  '9002',
  '9003',
  '9101',
  '9201',
  '9301',
  '9302',
  '9401',
  '9402',
  '9403',
  '9501',
  '9502',
  '9503',
  '9504',
  '9511',
  '9512',
  '9513',
  '9521',
  '9522',
  '9531',
  '9541',
  '9551',
  '9552',
  '9561',
  '9562',
  '9563',
  '9601',
  '9602',
  '9603',
  '9701',
  '9702',
  '9799',
  '9801',
  '9802',
  '9901',
  '9902',
];

export const createdIssueResponseFixture = {
  goodsIssueId: 9504,
  goodsIssueNo: 'GI-2026-950004',
  issueTypeCode: 'SAMPLE_GI_TYPE_A',
  sourceDocumentTypeCode: 'INBOUND_RECEIPT',
  sourceDocumentId: 9001,
  sourceWarehouseId: 9701,
  destinationTypeCode: 'DISPOSAL_SITE',
  destinationId: 9561,
  issuedAt: '2026-08-11T09:30:00+09:00',
  statusCode: 'SAMPLE_GI_STATUS_B',
  reasonCode: 'SAMPLE_GI_REASON_A',
  replacementExpected: false,
  erpMessageQueued: false,
};

export const createdIssueLineResponseFixtures = [
  {
    goodsIssueLineId: 9513,
    goodsIssueId: 9504,
    lineNo: 1,
    itemId: 9301,
    lotId: 9601,
    issueQty: 10,
    uomId: 9801,
    sourceLocationId: 9901,
    pickingLineId: null,
    inventoryTransactionLineId: null,
  },
];

export const SAMPLE_FORM_CODES = {
  issueType: 'SAMPLE_GI_TYPE_A',
  sourceDocumentType: 'INBOUND_RECEIPT',
  reason: 'SAMPLE_GI_REASON_A',
};
