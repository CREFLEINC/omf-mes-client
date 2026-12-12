import type { DocumentTypeEntry } from './document-types';
import type {
  ApprovalRequestDetailResponse,
  ApprovalStepResponse,
  CancelResultResponse,
  DocumentProgressDetailView,
  DocumentProgressItemView,
  DocumentProgressStepView,
  DocumentProgressView,
  DocumentSuccessorView,
} from './types';

const BASE_PROGRESS: DocumentProgressView = {
  documentTypeCode: 'GOODS_RECEIPT',
  documentId: 9001,
  documentNo: 'SYN-GR-2026-0001',
  documentDate: '2026-08-06',
  documentSubTypeCode: 'SYN_SUB_A',
  statusCode: 'SYN_STATUS_A',
  plannedQty: 1200,
  processedQty: 1200,
  remainingQty: 0,
  successorCount: 0,
  cancellable: true,
  cancelBlockedReasonCode: null,
  itemCode: 'SYN-ITEM-001',
  itemCount: 1,
};

export const documentProgress = (
  overrides: Partial<DocumentProgressView> = {},
): DocumentProgressView => ({ ...BASE_PROGRESS, ...overrides });

export const documentProgressFixtures: DocumentProgressView[] = [
  documentProgress(),
  documentProgress({
    documentId: 9002,
    documentNo: 'SYN-GR-2026-0002',
    documentSubTypeCode: 'SYN_SUB_B',
    statusCode: 'SYN_STATUS_B',
    processedQty: 800,
    remainingQty: 400,
    successorCount: 2,
    cancellable: false,
    cancelBlockedReasonCode: 'SUCCESSOR_EXISTS',
  }),
  documentProgress({
    documentId: 9003,
    documentNo: 'SYN-GR-2026-0003',
    documentDate: '2026-08-07',
    successorCount: 1,
    cancellable: false,
    cancelBlockedReasonCode: 'SYN_UNKNOWN_BLOCK_REASON',
  }),
  documentProgress({
    documentId: 9004,
    documentNo: 'SYN-GR-2026-0004',
    documentDate: '2026-08-08',
    documentSubTypeCode: null,
    cancellable: false,
    cancelBlockedReasonCode: null,
  }),
];

interface ProgressResponseShape extends DocumentProgressView {
  cancelApprovalRequestId: number | null;
  screenId: string | null;
}

export const toProgressResponse = (view: DocumentProgressView): ProgressResponseShape => ({
  ...view,
  cancelApprovalRequestId: 9501,
  screenId: 'SYN-SCREEN-01',
});

const BASE_STEP: DocumentProgressStepView = {
  stepCode: 'SYN_STEP_REGISTERED',
  occurredAt: '2026-08-06T09:14:00+09:00',
  actorName: '홍길동',
  inventoryTransactionNo: 'SYN-TX-9001',
  businessDate: '2026-08-06',
};

export const progressStep = (
  overrides: Partial<DocumentProgressStepView> = {},
): DocumentProgressStepView => ({ ...BASE_STEP, ...overrides });

export const progressStepFixtures: DocumentProgressStepView[] = [
  progressStep(),
  progressStep({
    stepCode: 'SYN_STEP_POSTED',
    occurredAt: '2026-08-06T10:20:00+09:00',
    actorName: null,
    inventoryTransactionNo: 'SYN-TX-9002',
  }),
  progressStep({
    stepCode: 'SYN_STEP_CHECKED',
    occurredAt: '2026-08-06T11:05:00+09:00',
    actorName: '김영희',
    inventoryTransactionNo: 'SYN-TX-9003',
    businessDate: null,
  }),
  progressStep({
    stepCode: 'SYN_STEP_CLOSED',
    occurredAt: '2026-08-06T08:40:00+09:00',
    actorName: '이관리',
    inventoryTransactionNo: null,
    businessDate: null,
  }),
];

const BASE_SUCCESSOR: DocumentSuccessorView = {
  successorTypeCode: 'GOODS_ISSUE',
  successorId: 9101,
  successorNo: 'SYN-GI-2026-0101',
  qty: 400,
  screenId: 'SYN-SCREEN-02',
};

export const documentSuccessor = (
  overrides: Partial<DocumentSuccessorView> = {},
): DocumentSuccessorView => ({ ...BASE_SUCCESSOR, ...overrides });

export const documentSuccessorFixtures: DocumentSuccessorView[] = [
  documentSuccessor(),
  documentSuccessor({
    successorId: 9102,
    successorNo: 'SYN-GI-2026-0102',
    qty: 100,
    screenId: null,
  }),
];

export const documentItemFixtures: DocumentProgressItemView[] = [
  {
    itemCode: 'SYN-ITEM-001',
    itemName: '합성 품목 A',
    plannedQty: 1000,
    processedQty: 1000,
    unitCode: 'EA',
  },
  {
    itemCode: 'SYN-ITEM-002',
    itemName: '합성 품목 B',
    plannedQty: 200,
    processedQty: 150,
    unitCode: 'KG',
  },
];

export const documentProgressDetail = (
  overrides: Partial<DocumentProgressDetailView> = {},
): DocumentProgressDetailView => ({
  progress: documentProgress({ statusCode: 'SYN_STATUS_DETAIL' }),
  screenId: 'SYN-SCREEN-01',
  cancelApprovalRequestId: null,
  steps: progressStepFixtures,
  successors: documentSuccessorFixtures,
  items: documentItemFixtures,
  ...overrides,
});

export const toDetailResponse = (view: DocumentProgressDetailView) => ({
  progress: {
    ...toProgressResponse(view.progress),
    screenId: view.screenId,
    cancelApprovalRequestId: view.cancelApprovalRequestId,
  },
  steps: view.steps,
  successors: view.successors,
  items: view.items,
});

export const APPROVAL_REQUEST_ID = 9501;

const BASE_APPROVAL_STEP: ApprovalStepResponse = {
  stepNo: 1,
  approverId: 9601,
  approverName: '김승인',
  decisionCode: 'APPROVED',
  decisionAt: '2026-08-06T15:02:00+09:00',
  decisionComment: '수량 확인함',
  isMine: false,
  isCurrent: false,
};

export const approvalStep = (
  overrides: Partial<ApprovalStepResponse> = {},
): ApprovalStepResponse => ({ ...BASE_APPROVAL_STEP, ...overrides });

export const approvalStepFixtures: ApprovalStepResponse[] = [
  approvalStep({ stepNo: 11 }),
  approvalStep({
    stepNo: 12,
    approverId: 9602,
    approverName: '박검토',
    decisionCode: null,
    decisionAt: null,
    decisionComment: null,
    isCurrent: true,
  }),
  approvalStep({
    stepNo: 13,
    approverId: 9603,
    approverName: '',
    decisionCode: null,
    decisionAt: null,
    decisionComment: null,
  }),
];

export const approvalRequestDetail = (
  overrides: Partial<ApprovalRequestDetailResponse['request']> = {},
  steps: ApprovalStepResponse[] = approvalStepFixtures,
): ApprovalRequestDetailResponse => ({
  request: {
    approvalRequestId: APPROVAL_REQUEST_ID,
    approvalRequestNo: 'SYN-AP-2026-0001',
    approvalTypeCode: 'GOODS_RECEIPT_CANCEL',
    requestedBy: 9701,
    requestedByName: '이상신',
    requestedAt: '2026-08-06T14:20:00+09:00',
    statusCode: 'SYN_APPROVAL_IN_PROGRESS',
    reason: '수량 오기입으로 취소합니다\n실사 차이표 대조 완료',
    target: {
      targetTypeCode: 'GOODS_RECEIPT',
      targetId: 9001,
      displayName: 'SYN-GR-2026-0001',
      openable: false,
    },
    currentStepNo: 2,
    totalStepNo: 3,
    isMyTurn: false,
    ...overrides,
  },
  steps,
});

export const cancelResult = (
  overrides: Partial<CancelResultResponse> = {},
): CancelResultResponse => ({
  documentTypeCode: 'GOODS_ISSUE',
  documentId: 9001,
  statusCode: 'SYN_STATUS_CANCELLED',
  reversed: true,
  reversalTransactionNo: 'SYN-TX-9501',
  reversalBusinessDate: '2026-08-07',
  ...overrides,
});

export const documentTypeFixtures: readonly DocumentTypeEntry[] = [
  { code: 'GOODS_RECEIPT', label: '합성 유형 가', cancelResource: null, disabledReason: null },
  {
    code: 'GOODS_ISSUE',
    label: '합성 유형 나',
    cancelResource: 'goods-receipts',
    disabledReason: null,
  },
  {
    code: 'INBOUND_RECEIPT',
    label: '합성 유형 다',
    cancelResource: 'goods-issues',
    disabledReason: '이 유형에는 상태 컬럼이 없어 진행현황을 볼 수 없습니다',
  },
];
