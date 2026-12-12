import type { StepStatus } from '@crefle/web-ui';
import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type ApprovalRequest = components['schemas']['ApprovalRequest'];
type ApprovalStep = components['schemas']['ApprovalStep'];

const t = messages.productDisposalRequest.approval;

const statusOf = (step: ApprovalStep, currentStepNo: number | null): StepStatus => {
  if (step.decisionCode === 'REJECTED') return 'rejected';
  if (step.decisionCode === 'APPROVED') return 'complete';

  return step.stepNo === currentStepNo ? 'current' : 'pending';
};

const describe = (step: ApprovalStep): string => {
  if (step.decisionCode === 'REJECTED') return t.rejected;
  if (step.decisionCode === 'APPROVED') return t.approved;

  return t.waiting;
};

export interface ProgressRow {
  stepNo: number;
  approver: string;
  decision: string;
  status: StepStatus;
}

export const toProgressRows = (detail: {
  request: ApprovalRequest;
  steps: readonly ApprovalStep[];
}): ProgressRow[] =>
  [...detail.steps]
    .sort((left, right) => left.stepNo - right.stepNo)
    .map((step) => ({
      stepNo: step.stepNo,
      approver: step.approverName.trim() === '' ? t.unknownApprover : step.approverName,
      decision: describe(step),
      status: statusOf(step, detail.request.currentStepNo),
    }));
