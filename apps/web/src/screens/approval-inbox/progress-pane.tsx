import { Chip, type ChipStatus, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { DetailHead } from '../../patterns/detail-head';
import { ListTable } from '../../patterns/list-table';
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

const STEP_COLUMNS: Column<StepProgressView>[] = [
  {
    key: 'step',
    header: t.progress.columns.step,
    align: 'center',
    width: '72px',
    render: (step) => (
      <span data-status={step.status} aria-current={step.status === 'current' ? 'step' : undefined}>
        {t.progress.stepNo(step.stepNo)}
      </span>
    ),
  },
  {
    key: 'approver',
    header: t.progress.columns.approver,
    align: 'center',
    render: (step) => step.approverLabel,
  },
  {
    key: 'status',
    header: t.progress.columns.status,
    width: '120px',
    align: 'center',
    render: (step) => (
      <Chip size="sm" status={STEP_TONE[step.status]}>
        {step.decisionCode === null ? step.waitingText : requestStatusLabelOf(step.decisionCode)}
      </Chip>
    ),
  },
  {
    key: 'decidedAt',
    header: t.progress.columns.decidedAt,
    align: 'center',
    width: '152px',
    render: (step) => step.decisionAtText ?? '-',
  },
];

export const ProgressPane = ({ view, isMyTurn = false }: ProgressPaneProps) => {
  const commented = view.steps.filter((step) => step.decisionComment !== null);

  return (
    <div className="detail-section" role="group" aria-label={t.panes.progress}>
      <div className="detail-section-head">
        <h3>{t.panes.progress}</h3>
        {view.isMultiStep && view.steps.length > 0 && (
          <span className="detail-section-count">{view.positionText}</span>
        )}
        {isMyTurn && (
          <Chip size="sm" status="info">
            {t.progress.myTurnBadge}
          </Chip>
        )}
      </div>

      {view.steps.length === 0 ? (
        <p className="field-note">{t.progress.noSteps}</p>
      ) : (
        <>
          <ListTable
            label={t.panes.progress}
            storageKey="omf-mes:approval-inbox:columns:progress"
            scrollX={false}
            columns={STEP_COLUMNS}
            rows={view.steps}
            getRowId={(step) => String(step.stepNo)}
          />
          {commented.length > 0 && (
            <DetailHead
              label={t.progress.commentLabel}
              cells={commented.map((step) => ({
                key: String(step.stepNo),
                label: view.isMultiStep
                  ? t.progress.stepCommentLabel(step.stepNo)
                  : t.progress.commentLabel,
                value: step.decisionComment,
                size: 'row',
              }))}
            />
          )}
        </>
      )}
    </div>
  );
};
