import type { ApprovalRequest, ApprovalRequestDetail, ApprovalStep, RequestRow } from './types';
import { toRequestRow } from './types';

const target = (
  targetId: number,
  displayName: string,
  openable: boolean,
  screenId?: string,
): ApprovalRequest['target'] => ({
  targetTypeCode: 'GOODS_RECEIPT',
  targetId,
  displayName,
  ...(screenId === undefined ? {} : { screenId }),
  openable,
});

const multilineReasonRequest: ApprovalRequest = {
  approvalRequestId: 9001,
  approvalRequestNo: 'SYNTH-REQ-001',
  approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
  requestedBy: 9301,
  requestedByName: '합성 상신자1',
  requestedAt: '2026-08-06T14:20:00+09:00',
  statusCode: 'SAMPLE-STATUS-OPEN',
  reason:
    '합성 사유 첫 줄\n둘째 줄은 훨씬 길게 이어지는 설명이고 목록의 요약 자리에는 오지 않아야 한다',
  target: target(9401, '합성 대상 문서 가', true, 'W-99-99'),
  currentStepNo: 2,
  totalStepNo: 3,
  isMyTurn: true,
};

const singleLineReasonRequest: ApprovalRequest = {
  approvalRequestId: 9002,
  approvalRequestNo: 'SYNTH-REQ-002',
  approvalTypeCode: 'INVENTORY_ADJUSTMENT',
  requestedBy: 9302,
  requestedByName: '합성 상신자2',
  requestedAt: '2026-08-05T09:05:00+09:00',
  statusCode: 'SAMPLE-STATUS-DONE',
  reason: '합성 사유 한 줄짜리',
  target: target(9402, '합성 대상 문서 나', false),
  currentStepNo: null,
  totalStepNo: 2,
  isMyTurn: false,
};

const namelessRequest: ApprovalRequest = {
  approvalRequestId: 9003,
  approvalRequestNo: 'SYNTH-REQ-003',
  approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
  requestedBy: 9303,
  requestedByName: '',
  requestedAt: '2026-08-04T18:40:00+09:00',
  statusCode: 'SAMPLE-STATUS-OPEN',
  reason: '합성 사유 셋',
  target: target(9403, '', true, 'W-99-98'),
  currentStepNo: 2,
  totalStepNo: 1,
  isMyTurn: false,
};

const blankLeadingReasonRequest: ApprovalRequest = {
  approvalRequestId: 9004,
  approvalRequestNo: 'SYNTH-REQ-004',
  approvalTypeCode: 'PURCHASE_ORDER',
  requestedBy: 9301,
  requestedByName: '합성 상신자1',
  requestedAt: '2026-08-03T11:00:00+09:00',
  statusCode: 'SAMPLE-STATUS-HOLD',
  reason: '\n   \n내용이 있는 첫 줄은 여기다',
  target: target(9401, '합성 대상 문서 가', true, 'W-99-99'),
  currentStepNo: 1,
  totalStepNo: 4,
  isMyTurn: false,
};

export const requestFixtures: ApprovalRequest[] = [
  multilineReasonRequest,
  singleLineReasonRequest,
  namelessRequest,
  blankLeadingReasonRequest,
];

export const requestRowFixtures: RequestRow[] = requestFixtures.map(toRequestRow);

export const FIRST_LINE_OF_MULTILINE_REASON = requestRowFixtures[0]?.reasonFirstLine ?? '';

export const SECOND_LINE_OF_MULTILINE_REASON =
  '둘째 줄은 훨씬 길게 이어지는 설명이고 목록의 요약 자리에는 오지 않아야 한다';

const step = (
  stepNo: number,
  approverName: string,
  overrides: Partial<ApprovalStep> = {},
): ApprovalStep => ({
  stepNo,
  approverId: 9500 + stepNo,
  approverName,
  isMine: false,
  isCurrent: false,
  ...overrides,
});

export const contradictoryMyTurnDetail: ApprovalRequestDetail = {
  request: multilineReasonRequest,
  steps: [
    step(1, '합성 승인자1', {
      decisionCode: 'APPROVED',
      decisionAt: '2026-08-06T15:02:00+09:00',
      decisionComment: '합성 결재 의견 하나',
      isCurrent: true,
    }),
  ],
};

export const contradictoryNotMyTurnDetail: ApprovalRequestDetail = {
  request: namelessRequest,
  steps: [step(1, '합성 승인자3', { isMine: true, isCurrent: true })],
};

export const finishedDetail: ApprovalRequestDetail = {
  request: singleLineReasonRequest,
  steps: [
    step(1, '합성 승인자1', {
      decisionCode: 'APPROVED',
      decisionAt: '2026-08-05T10:00:00+09:00',
      decisionComment: '합성 결재 의견 둘',
    }),
    step(2, '합성 승인자2', {
      decisionCode: 'APPROVED',
      decisionAt: '2026-08-05T11:30:00+09:00',
      decisionComment: null,
      isMine: true,
    }),
  ],
};

export const stalledDetail: ApprovalRequestDetail = {
  request: blankLeadingReasonRequest,
  steps: [
    step(1, '', { isCurrent: true }),
    step(2, '합성 승인자2'),
    step(3, '합성 승인자3'),
    step(4, '합성 승인자4'),
  ],
};

export const decidedDetail: ApprovalRequestDetail = {
  request: { ...multilineReasonRequest, currentStepNo: 3, isMyTurn: false },
  steps: [
    ...contradictoryMyTurnDetail.steps,
    step(2, '합성 승인자2', {
      decisionCode: 'APPROVED',
      decisionAt: '2026-08-06T16:10:00+09:00',
      decisionComment: '합성 결재 직후에 남은 의견',
      isMine: true,
    }),
  ],
};

export const noScreenIdTargetDetail: ApprovalRequestDetail = {
  request: {
    ...multilineReasonRequest,
    target: target(9401, '합성 대상 문서 가', true),
  },
  steps: contradictoryMyTurnDetail.steps,
};

export const outOfListDetail: ApprovalRequestDetail = {
  request: {
    ...multilineReasonRequest,
    approvalRequestId: 9909,
    approvalRequestNo: 'SYNTH-REQ-909',
    reason: '목록 밖 요청의 합성 사유',
  },
  steps: contradictoryMyTurnDetail.steps,
};
