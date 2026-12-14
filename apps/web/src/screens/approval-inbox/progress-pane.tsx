import { Chip, type ChipStatus } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { requestStatusLabelOf } from './code-options';
import type { RequestProgressView, StepProgressView } from './progress';

const t = messages.approvalInbox;

export interface ProgressPaneProps {
  view: RequestProgressView;
  isMyTurn?: boolean;
}

const STEP_TONE: Record<StepProgressView['status'], ChipStatus> = {
  complete: 'success',
  current: 'info',
  pending: 'idle',
  rejected: 'error',
};

export const ProgressPane = ({ view, isMyTurn = false }: ProgressPaneProps) => {
  const commented = view.steps.filter((step) => step.decisionComment !== null);

  return (
    <div className="approval-inbox-detail-section" role="group" aria-label={t.panes.progress}>
      <h3 className="approval-inbox-progress-head">
        {t.panes.progress}
        {isMyTurn && (
          <Chip size="sm" status="info">
            {t.progress.myTurnBadge}
          </Chip>
        )}
      </h3>

      {view.steps.length === 0 ? (
        <p className="field-note">{t.progress.noSteps}</p>
      ) : (
        <>
          {view.isMultiStep && (
            <dl className="approval-inbox-info-list">
              <div>
                <dt className="field-label">{t.progress.positionLabel}</dt>
                <dd>{view.positionText}</dd>
              </div>
            </dl>
          )}
          <table className="approval-inbox-progress-table">
            <thead>
              <tr>
                <th scope="col">{t.progress.columns.step}</th>
                <th scope="col">{t.progress.columns.approver}</th>
                <th scope="col">{t.progress.columns.status}</th>
                <th scope="col">{t.progress.columns.decidedAt}</th>
              </tr>
            </thead>
            <tbody>
              {view.steps.map((step) => (
                <tr
                  key={step.stepNo}
                  data-status={step.status}
                  aria-current={step.status === 'current' ? 'step' : undefined}
                >
                  <td data-align="end">{t.progress.stepNo(step.stepNo)}</td>
                  <td>{step.approverLabel}</td>
                  <td className="approval-inbox-progress-status">
                    <Chip size="sm" status={STEP_TONE[step.status]}>
                      {step.decisionCode === null
                        ? step.waitingText
                        : requestStatusLabelOf(step.decisionCode)}
                    </Chip>
                  </td>
                  <td data-align="center">{step.decisionAtText ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {commented.length > 0 && (
            <dl className="approval-inbox-info-list">
              {commented.map((step) => (
                <div key={step.stepNo}>
                  <dt className="field-label">
                    {view.isMultiStep
                      ? t.progress.stepCommentLabel(step.stepNo)
                      : t.progress.commentLabel}
                  </dt>
                  <dd>{step.decisionComment}</dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </div>
  );
};
