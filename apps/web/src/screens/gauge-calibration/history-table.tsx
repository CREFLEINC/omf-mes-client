import { Button, EmptyState, Skeleton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';
import { statusWord } from '../../patterns/status-words';

import {
  codeLabel,
  PLACEHOLDER_HISTORY_TYPES,
  PLACEHOLDER_RESULT_CODES,
  RESULT_WORDS,
} from './code-options';
import type { CalibrationView } from './types';

const t = messages.gaugeCalibration;

const optional = (value: string | null): string =>
  value === null || value.trim() === '' ? t.table.notAvailable : value;

const oneLine = (value: string | null) => {
  const text = optional(value);
  return (
    <CutHint className="cut-hint-text" text={text}>
      {text}
    </CutHint>
  );
};

const columns: Column<CalibrationView>[] = [
  {
    key: 'performedOn',
    header: t.table.performedOn,
    width: '104px',
    align: 'center',
    render: (row) => row.performedOn,
  },
  {
    key: 'equipmentCode',
    header: t.table.equipment,
    width: '144px',
    render: (row) => oneLine(row.equipmentCode),
  },
  {
    key: 'historyTypeCode',
    header: t.table.historyType,
    width: '88px',
    align: 'center',
    render: (row) => codeLabel(row.historyTypeCode, PLACEHOLDER_HISTORY_TYPES),
  },
  {
    key: 'resultCode',
    header: t.table.result,
    width: '88px',
    align: 'center',
    render: (row) =>
      statusWord(RESULT_WORDS, row.resultCode, codeLabel(row.resultCode, PLACEHOLDER_RESULT_CODES)),
  },
  {
    key: 'nextDueOn',
    header: t.table.nextDueOn,
    width: '104px',
    align: 'center',
    render: (row) => optional(row.nextDueOn),
  },
  {
    key: 'certificateNo',
    header: t.table.certificateNo,
    width: '144px',
    render: (row) => oneLine(row.certificateNo),
  },
  {
    key: 'agencyName',
    header: t.table.agency,
    width: '160px',
    render: (row) => oneLine(row.agencyName),
  },
  { key: 'remarks', header: t.table.remarks, render: (row) => oneLine(row.remarks) },
];

export interface HistoryTableProps {
  rows: CalibrationView[];
  isLoading: boolean;
  isBeyondLast: boolean;
  onFirstPage: () => void;
}

export const HistoryTable = ({ rows, isLoading, isBeyondLast, onFirstPage }: HistoryTableProps) => {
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
      storageKey="omf-mes:gauge-calibration:columns:history"
      columns={columns}
      rows={rows}
      getRowId={(row) => String(row.calibrationId)}
      empty={<EmptyState size="sm" live title={t.table.emptyTitle} description={t.table.empty} />}
    />
  );
};
