import { Button, EmptyState, SkeletonText, Stepper, type StepperItem } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { RequestProgressView, StepProgressView } from './approval-progress';
import { describeLoadError } from './load-error-banner';
import { isApprovalForbidden, isApprovalNotFound } from './queries';
import { DetailHead } from '../../patterns/detail-head';
import { toApiError } from '../../patterns/request';

const t = messages.documentProgress;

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
  onRetry: () => void;
}

const approvalTypeLabelOf = (code: string): string =>
  messages.approvalInbox.approvalTypeNames[code] ?? code;

const approvalStatusLabelOf = (code: string): string =>
  messages.approvalInbox.requestStatusNames[code] ?? code;

const describeStep = (step: StepProgressView): ReactNode => (
  <>
    <span className="field-note">
      {step.decisionCode === null ? step.waitingText : approvalStatusLabelOf(step.decisionCode)}
    </span>
    {step.decisionAtText !== null && <span className="field-note">{step.decisionAtText}</span>}
    {step.decisionComment !== null && <span className="field-note">{step.decisionComment}</span>}
  </>
);

export const ApprovalProgressPane = ({ state, onRetry }: ApprovalProgressPaneProps) => (
  <section className="detail-section" aria-label={t.approval.label}>
    <div className="detail-section-head">
      <h3>{t.approval.label}</h3>
    </div>

    {state.kind === 'notSubmitted' && (
      <EmptyState size="sm" live title={t.approval.notSubmittedTitle} />
    )}

    {state.kind === 'unusable' && (
      <EmptyState
        size="sm"
        live
        title={t.approval.unusableTitle}
        description={t.approval.unusableDescription}
      />
    )}

    {state.kind === 'loading' && (
      <div role="status" aria-label={t.loading.approval}>
        <SkeletonText lines={3} />
      </div>
    )}

    {state.kind === 'failed' && <FailedProgress error={state.error} onRetry={onRetry} />}

    {state.kind === 'ready' && <ReadyProgress view={state.view} />}
  </section>
);

interface FailedProgressProps {
  error: unknown;
  onRetry: () => void;
}

const FailedProgress = ({ error, onRetry }: FailedProgressProps) => {
  const forbidden = isApprovalForbidden(error);
  const notFound = isApprovalNotFound(error);

  const title = ((): string => {
    if (forbidden) return t.approval.forbiddenTitle;

    return notFound ? t.approval.notFoundTitle : t.approval.loadFailedTitle;
  })();

  const description = ((): string => {
    if (forbidden) return t.approval.forbiddenDescription;

    return notFound ? t.approval.notFoundDescription : describeLoadError(toApiError(error));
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
    </>
  );
};

interface ReadyProgressProps {
  view: RequestProgressView;
}

const ReadyProgress = ({ view }: ReadyProgressProps) => {
  const items: StepperItem[] = view.steps.map((step) => ({
    label: step.approverLabel,
    status: step.status,
    icon: step.stepNo,
    description: describeStep(step),
  }));

  return (
    <>
      <DetailHead
        label={t.approval.label}
        cells={[
          { key: 'requestNo', label: t.approval.requestNo, value: view.requestNo },
          {
            key: 'approvalType',
            label: t.approval.approvalType,
            value: approvalTypeLabelOf(view.approvalTypeCode),
          },
          {
            key: 'status',
            label: t.approval.status,
            value: approvalStatusLabelOf(view.statusCode),
          },
          { key: 'requester', label: t.approval.requester, value: view.requesterLabel },
          { key: 'requestedAt', label: t.approval.requestedAt, value: view.requestedAtText },
        ]}
      />

      <div className="field-cell">
        <span className="field-label">{t.approval.reason}</span>
        <div role="group" aria-label={t.approval.reasonPane}>
          {view.reasonLines.map((line, index) => (
            <p key={`${String(index)}:${line}`}>{toVisibleLine(line)}</p>
          ))}
        </div>
      </div>

      <p>{view.positionText}</p>

      {items.length === 0 ? (
        <p className="field-note">{t.approval.noSteps}</p>
      ) : (
        <Stepper orientation="vertical" size="sm" steps={items} />
      )}

      {view.isApproved && <p className="field-note">{t.approval.approvedNote}</p>}
    </>
  );
};
