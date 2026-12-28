import type { components } from '@omf-mes/api-client';

import type {
  AdjustLineDraft,
  ApprovalRequestDetailResponse,
  ApprovalStepResponse,
  CountVarianceLineView,
} from './types';

type InventoryCountResponse = components['schemas']['InventoryCount'];
type InventoryCountLineResponse = components['schemas']['InventoryCountLine'];
type InventoryBalanceResponse = components['schemas']['InventoryBalance'];
type InventoryAdjustmentDetailResponse = components['schemas']['InventoryAdjustmentDetailResponse'];
type InventoryAdjustmentLineResponse = components['schemas']['InventoryAdjustmentLine'];
type ApprovalRequestRefResponse = components['schemas']['ApprovalRequestRef'];

const BASE_COUNT: InventoryCountResponse = {
  inventoryCountId: 9101,
  inventoryCountNo: 'SAMPLE-IC-9101',
  countTypeCode: 'SAMPLE_CT_A',
  warehouseId: 9201,
  plannedDate: '2026-08-17',
  blindCount: false,
  statusCode: 'SAMPLE_IC_STATUS_A',
};

export const countResponse = (
  overrides: Partial<InventoryCountResponse> = {},
): InventoryCountResponse => ({ ...BASE_COUNT, ...overrides });

export const countFixtures: InventoryCountResponse[] = [
  countResponse(),
  countResponse({
    inventoryCountId: 9102,
    inventoryCountNo: 'SAMPLE-IC-9102',
    warehouseId: 9202,
    plannedDate: '2026-08-18',
  }),
];

const BASE_COUNT_LINE: InventoryCountLineResponse = {
  inventoryCountLineId: 9111,
  inventoryCountId: 9101,
  lineNo: 1,
  locationId: 9401,
  itemId: 9501,
  lotId: 9701,
  systemQty: 100,
  countedQty: 98,
  varianceQty: -2,
  uomId: 9601,
  varianceReasonCode: null,
  countedAt: '2026-08-17T09:12:00+09:00',
  counted: true,
};

export const countVarianceLineResponse = (
  overrides: Partial<InventoryCountLineResponse> = {},
): InventoryCountLineResponse => ({ ...BASE_COUNT_LINE, ...overrides });

export const countVarianceLineFixtures: InventoryCountLineResponse[] = [
  countVarianceLineResponse({ varianceReasonCode: 'SAMPLE_VR_A' }),
  countVarianceLineResponse({
    inventoryCountLineId: 9112,
    lineNo: 2,
    itemId: 9502,
    lotId: null,
    systemQty: 40,
    countedQty: 45,
    varianceQty: 5,
  }),
  countVarianceLineResponse({
    inventoryCountLineId: 9113,
    lineNo: 3,
    itemId: 9503,
    lotId: null,
    systemQty: 7,
    countedQty: 7,
    varianceQty: 0,
  }),
];

const BASE_COUNT_LINE_VIEW: CountVarianceLineView = {
  inventoryCountLineId: 9111,
  locationId: 9401,
  itemId: 9501,
  lotId: 9701,
  uomId: 9601,
  systemQty: 100,
  varianceQty: -2,
  isFoundStock: false,
  varianceReasonCode: null,
};

export const countVarianceLineView = (
  overrides: Partial<CountVarianceLineView> = {},
): CountVarianceLineView => ({ ...BASE_COUNT_LINE_VIEW, ...overrides });

const BASE_BALANCE: InventoryBalanceResponse = {
  groupBy: 'LOT',
  itemId: 9501,
  lotId: 9701,
  ownershipTypeCode: 'SAMPLE_OWN_A',
  onHandQty: 120,
  reservedQty: 0,
  pickedQty: 0,
  blockedQty: 0,
  inTransitQty: 0,
  availableQty: 120,
  uomId: 9601,
};

export const balanceResponse = (
  overrides: Partial<InventoryBalanceResponse> = {},
): InventoryBalanceResponse => ({ ...BASE_BALANCE, ...overrides });

export const balanceFixtures: InventoryBalanceResponse[] = [
  balanceResponse(),
  balanceResponse({ itemId: 9502, lotId: null, onHandQty: 0, availableQty: 0 }),
];

const BASE_ADJUSTMENT_LINE: InventoryAdjustmentLineResponse = {
  inventoryAdjustmentLineId: 9311,
  inventoryAdjustmentId: 9301,
  lineNo: 1,
  locationId: 9401,
  itemId: 9501,
  lotId: 9701,
  adjustmentQty: -20,
  uomId: 9601,
};

const { lotId: _unusedLotId, ...BASE_ADJUSTMENT_LINE_WITHOUT_LOT } = BASE_ADJUSTMENT_LINE;

export interface AdjustmentDetailOverrides {
  inventoryAdjustmentId?: number;
  inventoryAdjustmentNo?: string;
  statusCode?: string;
  erpMessageQueued?: boolean | null;
  lineCount?: number;
  approvalRequestId?: number;
  adjustedAt?: string;
}

export const adjustmentDetailBody = (
  overrides: AdjustmentDetailOverrides = {},
): InventoryAdjustmentDetailResponse => {
  const {
    inventoryAdjustmentId = 9301,
    inventoryAdjustmentNo = 'SAMPLE-IA-9301',
    statusCode = 'SAMPLE_IA_STATUS_A',
    erpMessageQueued = true,
    lineCount = 1,
    approvalRequestId,
    adjustedAt,
  } = overrides;

  return {
    inventoryAdjustment: {
      inventoryAdjustmentId,
      inventoryAdjustmentNo,
      reasonCode: 'SAMPLE_AR_A',
      statusCode,
      ...(erpMessageQueued === null ? {} : { erpMessageQueued }),
      ...(approvalRequestId === undefined ? {} : { approvalRequestId }),
      ...(adjustedAt === undefined ? {} : { adjustedAt }),
    },
    lines: Array.from({ length: lineCount }, (_unused, index) => ({
      ...(index === 1 ? BASE_ADJUSTMENT_LINE_WITHOUT_LOT : BASE_ADJUSTMENT_LINE),
      inventoryAdjustmentLineId: BASE_ADJUSTMENT_LINE.inventoryAdjustmentLineId + index,
      lineNo: index + 1,
    })),
  };
};

export const adjustmentSummaryBody = (
  overrides: Partial<components['schemas']['InventoryAdjustment']> = {},
): components['schemas']['InventoryAdjustment'] => ({
  inventoryAdjustmentId: 9301,
  inventoryAdjustmentNo: 'SAMPLE-IA-9301',
  reasonCode: 'SAMPLE_AR_A',
  statusCode: 'SAMPLE_IA_STATUS_A',
  ...overrides,
});

export const adjustmentListFixtures: components['schemas']['InventoryAdjustment'][] = [
  adjustmentSummaryBody(),
  adjustmentSummaryBody({
    inventoryAdjustmentId: 9302,
    inventoryAdjustmentNo: 'SAMPLE-IA-9302',
    inventoryCountId: 9101,
    statusCode: 'SAMPLE_IA_STATUS_B',
    adjustedAt: '2026-08-18T14:05:00+09:00',
    erpMessageQueued: true,
  }),
  adjustmentSummaryBody({
    inventoryAdjustmentId: 9303,
    inventoryAdjustmentNo: 'SAMPLE-IA-9303',
    statusCode: 'SAMPLE_IA_STATUS_B',
    adjustedAt: '2026-08-17T09:30:00+09:00',
  }),
];

export interface PostedAdjustmentOverrides {
  adjustedAt?: string | null;
  statusCode?: string;
  inventoryAdjustmentNo?: string;
  approvalRequestId?: number;
}

export const postedAdjustmentBody = (
  overrides: PostedAdjustmentOverrides = {},
): components['schemas']['InventoryAdjustment'] => {
  const {
    adjustedAt = '2026-08-18T14:05:00+09:00',
    statusCode = 'SAMPLE_IA_STATUS_B',
    inventoryAdjustmentNo = 'SAMPLE-IA-9301',
    approvalRequestId,
  } = overrides;

  return {
    inventoryAdjustmentId: 9301,
    inventoryAdjustmentNo,
    reasonCode: 'SAMPLE_AR_A',
    statusCode,
    ...(adjustedAt === null ? {} : { adjustedAt }),
    ...(approvalRequestId === undefined ? {} : { approvalRequestId }),
  };
};

export const approvalRequestRefBody = (approvalRequestId = 9801): ApprovalRequestRefResponse => ({
  approvalRequestId,
});

const BASE_APPROVAL_STEP: ApprovalStepResponse = {
  stepNo: 1,
  approverId: 9811,
  approverName: '합성 결재자 가',
  decisionCode: 'APPROVED',
  decisionAt: '2026-08-18T15:02:00+09:00',
  decisionComment: '합성 결재 의견',
  isMine: true,
  isCurrent: false,
};

export const approvalStep = (
  overrides: Partial<ApprovalStepResponse> = {},
): ApprovalStepResponse => ({ ...BASE_APPROVAL_STEP, ...overrides });

export const approvalRequestDetailBody = (
  overrides: Partial<ApprovalRequestDetailResponse['request']> = {},
): ApprovalRequestDetailResponse => ({
  request: {
    approvalRequestId: 9801,
    approvalRequestNo: 'SAMPLE-AP-0001',
    approvalTypeCode: 'INVENTORY_ADJUSTMENT',
    requestedBy: 9821,
    requestedByName: '합성 상신자 가',
    requestedAt: '2026-08-18T14:35:00+09:00',
    statusCode: 'SAMPLE_AP_STATUS_A',
    reason: '합성 조정 사유 첫 줄\n\n둘째 문단 — 근거를 적는 자리',
    target: {
      targetTypeCode: 'INVENTORY_ADJUSTMENT',
      targetId: 9301,
      displayName: '합성 대상 문서',
      openable: false,
    },
    currentStepNo: 4,
    totalStepNo: 4,
    isMyTurn: true,
    ...overrides,
  },
  steps: [
    approvalStep(),
    approvalStep({
      stepNo: 4,
      approverId: 9812,
      approverName: '',
      decisionCode: null,
      decisionAt: null,
      decisionComment: null,
      isCurrent: true,
    }),
  ],
});

export const SAMPLE_APPROVED_STATUS = 'SAMPLE_AP_STATUS_A';

export const SAMPLE_REJECTION_DECISION = 'REJECTED';

const BASE_LINE_DRAFT: AdjustLineDraft = {
  key: 's1:new:1',
  countLineId: null,
  countSystemQty: null,
  countReasonCode: null,
  locationId: '9401',
  itemId: '9501',
  lotId: '9701',
  uomId: '9601',
  adjustmentQtyText: '-20',
};

export const adjustLineDraft = (overrides: Partial<AdjustLineDraft> = {}): AdjustLineDraft => ({
  ...BASE_LINE_DRAFT,
  ...overrides,
});

export const warehouseFixtures = [
  {
    warehouseId: 9201,
    warehouseCode: 'SAMPLE-WH-01',
    warehouseName: '합성 창고 가',
    isActive: true,
  },
  {
    warehouseId: 9202,
    warehouseCode: 'SAMPLE-WH-02',
    warehouseName: '합성 창고 나',
    isActive: true,
  },
];

export const locationFixtures = [
  {
    locationId: 9401,
    locationCode: 'SAMPLE-LOC-01',
    locationName: '합성 위치 가',
    isActive: true,
  },
  {
    locationId: 9402,
    locationCode: 'SAMPLE-LOC-02',
    locationName: '합성 위치 나',
    isActive: false,
  },
];

export const itemFixtures = [
  { itemId: 9501, itemCode: 'SAMPLE-ITEM-A', itemName: '합성 품목 가', isActive: true },
  { itemId: 9502, itemCode: 'SAMPLE-ITEM-B', itemName: '합성 품목 나', isActive: true },
];

export const uomFixtures = [
  { uomId: 9601, uomCode: 'SAMPLE-EA', uomName: '합성 단위 개', isActive: true },
];

export const lotFixtures = [{ lotId: 9701, lotNo: 'SAMPLE-LOT-0001', itemId: 9501 }];

export const reasonGroupFixtures = [
  {
    codeGroupId: 9902,
    groupCode: 'INVENTORY_ADJUSTMENT_REASON_SYN_OTHER',
    groupName: '합성 이웃 그룹',
    isActive: true,
  },
  {
    codeGroupId: 9901,
    groupCode: 'INVENTORY_ADJUSTMENT_REASON',
    groupName: '합성 조정 사유',
    isActive: true,
  },
];

export const reasonCodeValueFixtures = [
  {
    codeValueId: 9911,
    codeGroupId: 9901,
    code: 'SYN-RSN-ALPHA',
    codeName: '합성 사유 가',
    displayOrder: 1,
    isActive: true,
  },
  {
    codeValueId: 9912,
    codeGroupId: 9901,
    code: 'SYN-RSN-OMEGA',
    codeName: '합성 사유 나',
    displayOrder: 2,
    isActive: true,
  },
];
