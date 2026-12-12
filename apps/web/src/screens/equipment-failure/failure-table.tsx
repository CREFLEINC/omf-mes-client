import { Button, Chip, EmptyState, Skeleton, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import {
  DONE_STATUS,
  formatMoment,
  HANDLING_STATUS,
  occurrenceLabel,
  statusLabel,
  type BreakdownReportView,
} from './types';

const t = messages.equipmentFailure;

const statusTone = (code: string): 'idle' | 'info' | 'error' => {
  if (code === DONE_STATUS) return 'idle';
  if (code === HANDLING_STATUS) return 'info';

  return 'error';
};

const optional = (value: string | null): string =>
  value === null || value.trim() === '' ? t.table.notAvailable : value;

export interface FailureTableProps {
  rows: BreakdownReportView[];
  selectedId: number | null;
  isLoading: boolean;
  isBeyondLast: boolean;
  onSelect: (breakdownId: number) => void;
  onFirstPage: () => void;
}

export const FailureTable = ({
  rows,
  selectedId,
  isLoading,
  isBeyondLast,
  onSelect,
  onFirstPage,
}: FailureTableProps) => {
  const columns: Column<BreakdownReportView>[] = [
    {
      key: 'breakdown',
      header: t.table.breakdownNo,
      render: (row) => (
        <span className="stacked-cell">
          <span>
            <button
              type="button"
              className={`link-cell ${ROW_PICK_CLASS}`}
              aria-current={row.breakdownId === selectedId ? 'true' : undefined}
              onClick={() => {
                onSelect(row.breakdownId);
              }}
            >
              {optional(row.breakdownNo)}
            </button>
          </span>
          <span>{optional(row.equipmentCode)}</span>
        </span>
      ),
    },
    { key: 'symptom', header: t.table.symptom, render: (row) => row.symptom },
    {
      key: 'reported',
      header: t.table.reportedAt,
      render: (row) => (
        <span className="stacked-cell">
          <span>{formatMoment(row.reportedAt)}</span>
          <span>
            <Chip size="sm" status={statusTone(row.statusCode)}>
              {statusLabel(row.statusCode)}
            </Chip>
            {` ${occurrenceLabel(row.occurrenceStateCode)}`}
          </span>
        </span>
      ),
    },
  ];

  if (isLoading) return <Skeleton variant="rect" height="12rem" />;

  if (isBeyondLast) {
    return (
      <EmptyState
        size="sm"
        live
        title={t.table.beyondLastTitle}
        description={t.table.beyondLast}
        action={
          <Button variant="outlined" onClick={onFirstPage}>
            {t.table.firstPage}
          </Button>
        }
      />
    );
  }

  return (
    <div className="row-pick-box" {...rowPickHandlers}>
      <Table
        caption={<span className="equipment-failure-table-caption">{t.panes.list}</span>}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.breakdownId)}
        density="compact"
        empty={<EmptyState size="sm" live title={t.table.emptyTitle} description={t.table.empty} />}
      />
    </div>
  );
};
