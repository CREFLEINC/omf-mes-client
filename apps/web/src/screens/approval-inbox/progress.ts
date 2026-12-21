import type { StepStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import {
  formatDateTime,
  readableName,
  type ApprovalRequestDetail,
  type ApprovalStep,
} from './types';

const t = messages.approvalInbox;

export const REJECTION_DECISION_CODES = ['REJECTED'] as const;

export const WITHDRAWN_STATUS_CODE = 'WITHDRAWN';

export interface StepProgressView {
  stepNo: number;
  status: StepStatus;
  approverLabel: string;
  decisionCode: string | null;
  decisionAtText: string | null;
  decisionComment: string | null;
  waitingText: string | null;
  isMine: boolean;
}

export interface RequestProgressView {
  positionText: string;
  turnText: string;
  isMultiStep: boolean;
  steps: StepProgressView[];
}

const filled = (value: string | null | undefined): string | null => {
  const text = value ?? '';

  return text === '' ? null : text;
};

const statusOf = (step: ApprovalStep, rejectionCodes: readonly string[]): StepStatus => {
  const decisionCode = filled(step.decisionCode);

  if (decisionCode === null) return step.isCurrent ? 'current' : 'pending';

  return rejectionCodes.includes(decisionCode) ? 'rejected' : 'complete';
};

const waitingTextOf = (step: ApprovalStep, withdrawn: boolean): string | null => {
  if (filled(step.decisionCode) !== null) return null;
  if (withdrawn) return t.requestStatusNames[WITHDRAWN_STATUS_CODE] ?? WITHDRAWN_STATUS_CODE;

  return step.isCurrent ? t.progress.waitingCurrent : t.progress.waitingPending;
};

export const toStepProgressViews = (
  steps: ApprovalStep[],
  rejectionCodes: readonly string[],
  withdrawn = false,
): StepProgressView[] =>
  steps.map((step) => ({
    stepNo: step.stepNo,
    status: statusOf(step, rejectionCodes),
    approverLabel: readableName(step.approverName, t.values.unknownApprover),
    decisionCode: filled(step.decisionCode),
    decisionAtText: (() => {
      const decisionAt = filled(step.decisionAt);

      return decisionAt === null ? null : formatDateTime(decisionAt);
    })(),
    decisionComment: filled(step.decisionComment),
    waitingText: waitingTextOf(step, withdrawn),
    isMine: step.isMine,
  }));

export const toRequestProgressView = (
  detail: ApprovalRequestDetail,
  rejectionCodes: readonly string[],
): RequestProgressView => {
  const { request, steps } = detail;
  const withdrawn = request.statusCode === WITHDRAWN_STATUS_CODE;

  const positionText = ((): string => {
    if (withdrawn) return t.progress.withdrawn(request.totalStepNo);

    return request.currentStepNo === null
      ? t.progress.finished(request.totalStepNo)
      : t.progress.position(request.currentStepNo, request.totalStepNo);
  })();

  return {
    positionText,
    turnText: request.isMyTurn ? t.progress.myTurn : t.progress.notMyTurn,
    isMultiStep: request.totalStepNo > 1,
    steps: toStepProgressViews(steps, rejectionCodes, withdrawn),
  };
};
