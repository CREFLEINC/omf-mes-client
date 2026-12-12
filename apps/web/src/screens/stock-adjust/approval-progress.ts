import type { StepStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { toReasonLines } from './reason-draft';
import { formatDateTime, readableName } from './types';
import type {
  ApprovalRequestDetailResponse,
  ApprovalStepResponse,
  PostedAdjustmentView,
} from './types';

const t = messages.stockAdjust;

export const APPROVED_APPROVAL_STATUS_CODES: readonly string[] = [];

export const REJECTION_DECISION_CODES = ['REJECTED'] as const;

export type Submission =
  | { kind: 'notSubmitted' }
  | { kind: 'submitted'; approvalRequestId: number }
  | { kind: 'unusable' };

export type PostedTime = { kind: 'known'; text: string } | { kind: 'unknown' };

export type Posting =
  { kind: 'notPosted' } | { kind: 'posted'; at: PostedTime; statusCode: string };

export const readPosting = (posted: PostedAdjustmentView | null): Posting => {
  if (posted === null) return { kind: 'notPosted' };

  const adjustedAt = (posted.adjustedAt ?? '').trim();

  return {
    kind: 'posted',
    at:
      adjustedAt === '' ? { kind: 'unknown' } : { kind: 'known', text: formatDateTime(adjustedAt) },
    statusCode: posted.statusCode,
  };
};

export const readSubmission = (approvalRequestId: number | null | undefined): Submission => {
  if (approvalRequestId === null || approvalRequestId === undefined) {
    return { kind: 'notSubmitted' };
  }

  if (!Number.isInteger(approvalRequestId) || approvalRequestId < 1) {
    return { kind: 'unusable' };
  }

  return { kind: 'submitted', approvalRequestId };
};

export const isApprovalJudgePending = (approvedCodes: readonly string[]): boolean =>
  approvedCodes.length === 0;

export const isApproved = (code: string, approvedCodes: readonly string[]): boolean =>
  approvedCodes.includes(code);

export interface StepProgressView {
  stepNo: number;
  status: StepStatus;
  approverLabel: string;
  decisionCode: string | null;
  decisionAtText: string | null;
  decisionComment: string | null;
  waitingText: string | null;
}

export interface RequestProgressView {
  requestNo: string;
  approvalTypeCode: string;
  statusCode: string;
  requesterLabel: string;
  requestedAtText: string;
  reasonLines: string[];
  positionText: string;
  isApproved: boolean;
  steps: StepProgressView[];
}

const filled = (value: string | null | undefined): string | null => {
  const text = value ?? '';

  return text === '' ? null : text;
};

const statusOf = (step: ApprovalStepResponse, rejectionCodes: readonly string[]): StepStatus => {
  const decisionCode = filled(step.decisionCode);

  if (decisionCode === null) return step.isCurrent ? 'current' : 'pending';

  return rejectionCodes.includes(decisionCode) ? 'rejected' : 'complete';
};

const waitingTextOf = (step: ApprovalStepResponse): string | null => {
  if (filled(step.decisionCode) !== null) return null;

  return step.isCurrent ? t.progress.waitingCurrent : t.progress.waitingPending;
};

export const toStepProgressViews = (
  steps: readonly ApprovalStepResponse[],
  rejectionCodes: readonly string[],
): StepProgressView[] =>
  steps.map((step) => {
    const decisionAt = filled(step.decisionAt);

    return {
      stepNo: step.stepNo,
      status: statusOf(step, rejectionCodes),
      approverLabel: readableName(step.approverName, t.values.unknownApprover),
      decisionCode: filled(step.decisionCode),
      decisionAtText: decisionAt === null ? null : formatDateTime(decisionAt),
      decisionComment: filled(step.decisionComment),
      waitingText: waitingTextOf(step),
    };
  });

export const toRequestProgressView = (
  detail: ApprovalRequestDetailResponse,
  rejectionCodes: readonly string[],
  approvedCodes: readonly string[],
): RequestProgressView => {
  const { request, steps } = detail;

  return {
    requestNo: request.approvalRequestNo,
    approvalTypeCode: request.approvalTypeCode,
    statusCode: request.statusCode,
    requesterLabel: readableName(request.requestedByName, t.values.unknownRequester),
    requestedAtText: formatDateTime(request.requestedAt),
    reasonLines:
      request.reason.trim() === '' ? [t.progress.emptyReason] : toReasonLines(request.reason),
    positionText:
      request.currentStepNo === null
        ? t.progress.finished(request.totalStepNo)
        : t.progress.position(request.currentStepNo, request.totalStepNo),
    isApproved: isApproved(request.statusCode, approvedCodes),
    steps: toStepProgressViews(steps, rejectionCodes),
  };
};
