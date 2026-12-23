import { Button, EmptyState, SkeletonText, Stepper, type StepperItem } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import {
  DISPOSAL_APPROVAL_TYPE_CODE,
  type RequestProgressView,
  StepProgressView,
} from './approval-progress';
import { describeLoadError } from './load-error-banner';
import { isApprovalForbidden, isApprovalNotFound } from './queries';
import { toApiError } from '../../patterns/request';

const t = messages.disposalIssue;

export const NO_BREAK_SPACE = '\u00a0';

export const toVisibleLine = (line: string): string => {
  if (line === '') return NO_BREAK_SPACE;

  const indentLength = line.length - line.trimStart().length;

  return indentLength === 0 ? line : NO_BREAK_SPACE.repeat(indentLength) + line.slice(indentLength);
};

export type ApprovalProgressState =
  | { kind: 'notSubmitted' }
  | { kind: 'unusable' }
  | { kind: 'loading' }
  | { kind: 'ready'; view: RequestProgressView }
  | { kind: 'failed'; error: unknown };

export interface ApprovalProgressPaneProps {
  state: ApprovalProgressState;
  isJudgePending: boolean;
  isIssueClosed: boolean;
  onRetry: () => void;
}

const describeStep = (step: StepProgressView): ReactNode => (
  <>
    <span className="field-note">
      {step.decisionCode === null
        ? step.waitingText
        : (messages.approvalInbox.requestStatusNames[step.decisionCode] ?? step.decisionCode)}
    </span>
    {step.decisionAtText !== null && <span className="field-note">{step.decisionAtText}</span>}
    {step.decisionComment !== null && <span className="field-note">{step.decisionComment}</span>}
  </>
);

export const ApprovalProgressPane = ({
  state,
  isJudgePending,
  isIssueClosed,
  onRetry,
}: ApprovalProgressPaneProps) => (
  <div role="group" aria-label={t.progress.label}>
    {state.kind === 'notSubmitted' && (
      <EmptyState
        size="sm"
        live
        title={t.progress.notSubmittedTitle}
        description={isIssueClosed ? undefined : t.progress.notSubmittedDescription}
      />
    )}

    {state.kind === 'unusable' && (
      <EmptyState
        size="sm"
        live
        title={t.progress.unusableTitle}
        description={t.progress.unusableDescription}
      />
    )}

    {state.kind === 'loading' && (
      <div role="status" aria-label={t.loading.approvalRequest}>
        <SkeletonText lines={3} />
      </div>
    )}

    {state.kind === 'failed' && <FailedProgress error={state.error} onRetry={onRetry} />}

    {state.kind === 'ready' && (
      <ReadyProgress
        view={state.view}
        isJudgePending={isJudgePending}
        isIssueClosed={isIssueClosed}
      />
    )}
  </div>
);

interface FailedProgressProps {
  error: unknown;
  onRetry: () => void;
}

const FailedProgress = ({ error, onRetry }: FailedProgressProps) => {
  const forbidden = isApprovalForbidden(error);
  const notFound = isApprovalNotFound(error);

  const title = ((): string => {
    if (forbidden) return t.progress.forbiddenTitle;

    return notFound ? t.progress.notFoundTitle : t.progress.loadFailedTitle;
  })();

  const description = ((): string => {
    if (forbidden) return t.progress.forbiddenDescription;

    return notFound ? t.progress.notFoundDescription : describeLoadError(toApiError(error));
  })();

  return (
    <>
      <EmptyState
        size="sm"
        live
        title={title}
        description={description}
        action={
          forbidden ? undefined : (
            <Button variant="outlined" onClick={onRetry}>
              {messages.common.retry}
            </Button>
          )
        }
      />
      <p className="field-note">{t.progress.loadFailedNote}</p>
    </>
  );
};

interface ReadyProgressProps {
  view: RequestProgressView;
  isJudgePending: boolean;
  isIssueClosed: boolean;
}

const ReadyProgress = ({ view, isJudgePending, isIssueClosed }: ReadyProgressProps) => {
  const items: StepperItem[] = view.steps.map((step) => ({
    label: step.approverLabel,
    status: step.status,
    icon: step.stepNo,
    description: describeStep(step),
  }));
  const facts = [
    { label: t.progress.requestNo, value: view.requestNo },
    {
      label: t.progress.approvalType,
      value:
        messages.approvalInbox.approvalTypeNames[view.approvalTypeCode] ?? view.approvalTypeCode,
    },
    {
      label: t.progress.status,
      value: messages.approvalInbox.requestStatusNames[view.statusCode] ?? view.statusCode,
    },
    { label: t.progress.requester, value: view.requesterLabel },
    { label: t.progress.requestedAt, value: view.requestedAtText },
  ];

  return (
    <>
      <div className="bom-parent-box inbound-head disposal-approval-facts">
        <dl className="bom-parent-grid">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
          <div className="inbound-head-row">
            <dt>{t.progress.reason}</dt>
            <dd>
              <div role="group" aria-label={t.progress.reasonPane}>
                {view.reasonLines.map((line, index) => (
                  <p key={`${String(index)}:${line}`}>{toVisibleLine(line)}</p>
                ))}
              </div>
            </dd>
          </div>
        </dl>
      </div>

      <div className="pane disposal-issue-steps">
        <p>{view.positionText}</p>

        {items.length === 0 ? (
          <p className="field-note">{t.progress.noSteps}</p>
        ) : (
          <Stepper orientation="vertical" size="sm" steps={items} />
        )}
      </div>

      {!isJudgePending &&
        view.isApproved &&
        view.approvalTypeCode === DISPOSAL_APPROVAL_TYPE_CODE &&
        !isIssueClosed && <p className="field-note">{t.progress.approvedNotPostedNote}</p>}
    </>
  );
};
