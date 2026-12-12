import { Button, Chip, EmptyState, Skeleton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { statusWord } from '../../patterns/status-words';
import {
  DONE_STATUS,
  formatMoment,
  HANDLING_STATUS,
  OCCURRENCE_WORDS,
  occurrenceLabel,
  STATUS_WORDS,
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
      width: '224px',
      render: (row) => (
        <span className="stacked-cell">
          <span>{optional(row.breakdownNo)}</span>
          <span>{optional(row.equipmentCode)}</span>
        </span>
      ),
    },
    {
      key: 'symptom',
      header: t.table.symptom,
      render: (row) => (
        <CutHint className="cut-hint-text" text={row.symptom}>
          {row.symptom}
        </CutHint>
      ),
    },
    {
      key: 'reported',
      header: t.table.reportedAt,
      align: 'center',
      width: '264px',
      render: (row) => (
        <span className="stacked-cell">
          <span>{formatMoment(row.reportedAt)}</span>
          <span>
            <Chip size="sm" status={statusTone(row.statusCode)}>
              {statusWord(STATUS_WORDS, row.statusCode, statusLabel(row.statusCode))}
            </Chip>{' '}
            {statusWord(
              OCCURRENCE_WORDS,
              row.occurrenceStateCode,
              occurrenceLabel(row.occurrenceStateCode),
            )}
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
    <ListTable
      label={t.panes.list}
      storageKey="omf-mes:equipment-failure:columns:list"
      className="equipment-failure-list-table"
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.breakdownId)}
      pick={{
        currentId: selectedId === null ? null : String(selectedId),
        onPick: (row) => {
          onSelect(row.breakdownId);
        },
        label: (row) => optional(row.breakdownNo),
      }}
      empty={<EmptyState size="sm" live title={t.table.emptyTitle} description={t.table.empty} />}
    />
  );
};
