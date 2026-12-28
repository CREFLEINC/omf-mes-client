import { type Column, EmptyState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { describeLedgerRef, readLedgerRef } from './ledger-ref';
import type { CodeNameOf } from './queries';
import type { DocumentProgressStepView } from './types';
import { formatPlantDateTime } from '../../patterns/plant-time';

const t = messages.documentProgress;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

export const formatStepAt = (value: string): string => {
  return formatPlantDateTime(value) ?? value;
};

export const buildStepColumns = (stepName: CodeNameOf): Column<DocumentProgressStepView>[] => [
  {
    key: 'stepCode',
    header: t.steps.stepCode,
    width: '136px',
    align: 'center',
    render: (step) => stepName(step.stepCode),
  },
  {
    key: 'occurredAt',
    header: t.steps.occurredAt,
    align: 'center',
    width: '152px',
    render: (step) => formatStepAt(step.occurredAt),
  },
  {
    key: 'actorName',
    header: t.steps.actor,
    width: '152px',
    align: 'center',
    render: (step) => oneLine(step.actorName ?? t.steps.systemActor),
  },
  {
    key: 'ledger',
    header: t.steps.ledger,
    align: 'center',
    render: (step) => oneLine(describeLedgerRef(readLedgerRef(step))),
  },
];

export interface StepsPaneProps {
  steps: DocumentProgressStepView[];
  stepName: CodeNameOf;
}

export const StepsPane = ({ steps, stepName }: StepsPaneProps) => (
  <section className="detail-section" aria-label={t.steps.caption}>
    <div className="detail-section-head">
      <h3>{t.steps.caption}</h3>
      <span className="detail-section-count">{messages.common.paneList.count(steps.length)}</span>
    </div>
    <ListTable
      label={t.steps.caption}
      storageKey="omf-mes:document-progress:columns:steps"
      scrollX={false}
      columns={buildStepColumns(stepName)}
      rows={steps}
      getRowId={(step) => `${step.stepCode}:${step.occurredAt}`}
      empty={<EmptyState size="sm" title={t.steps.emptyTitle} />}
    />
  </section>
);
