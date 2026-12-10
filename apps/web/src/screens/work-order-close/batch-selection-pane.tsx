import { Button, type Column, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { type BatchCloseTarget, countBatchJudgments } from './batch-close';

const t = messages.workOrderClose.batch;

export interface WorkOrderBatchSelectionPaneProps {
  targets: readonly BatchCloseTarget[];
  onClear: () => void;
  onClose: () => void;
}

/**
 * 체크한 작업지시가 있으면 상세 자리에 서는 선택 요약(사용자 결정 2026-12-10 안 B). 판정별 건수와 작업지시마다 필요한 입력을
 * 보이고, 단추 줄은 상세의 마감 단추 줄과 같은 자리에 둔다.
 */
export const WorkOrderBatchSelectionPane = ({
  targets,
  onClear,
  onClose,
}: WorkOrderBatchSelectionPaneProps) => {
  const counts = countBatchJudgments(targets);
  const columns: Column<BatchCloseTarget>[] = [
    { key: 'workOrderNo', header: t.columns.workOrderNo, render: (row) => row.workOrderNo },
    {
      key: 'judgment',
      header: t.columns.judgment,
      align: 'center',
      render: (row) => row.judgmentLabel,
    },
    { key: 'needs', header: t.columns.needs, render: (row) => t.needs[row.judgment] },
  ];
  const judgments = messages.workOrderClose.detailSummary.judgments;

  return (
    <section
      aria-label={t.pane(targets.length)}
      className="pane po-board-pane work-order-batch-pane"
    >
      <div className="work-order-batch-body">
        <h2 className="pane-title">{t.pane(targets.length)}</h2>
        <dl className="work-order-batch-counts">
          {(['NORMAL', 'UNDER', 'OVER'] as const).map((judgment) => (
            <div key={judgment} data-judgment={judgment}>
              <dt>{judgments[judgment]}</dt>
              <dd>{counts[judgment]}</dd>
            </div>
          ))}
        </dl>
        <div className="wide-table">
          <Table
            density="compact"
            caption={
              <span className="work-order-close-table-caption">{t.pane(targets.length)}</span>
            }
            columns={columns}
            rows={[...targets]}
            getRowId={(row) => String(row.workOrderId)}
            sort={null}
          />
        </div>
      </div>
      <div className="work-order-close-actions">
        <Button variant="outlined" onClick={onClear}>
          {t.clear}
        </Button>
        <Button onClick={onClose}>{t.close(targets.length)}</Button>
      </div>
    </section>
  );
};
