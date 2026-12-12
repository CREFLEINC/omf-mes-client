import { Button, EmptyState, Skeleton, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { codeLabel, PLACEHOLDER_HISTORY_TYPES, PLACEHOLDER_RESULT_CODES } from './code-options';
import type { CalibrationView } from './types';

const t = messages.gaugeCalibration;

const optional = (value: string | null): string =>
  value === null || value.trim() === '' ? t.table.notAvailable : value;

const columns: Column<CalibrationView>[] = [
  {
    key: 'performedOn',
    header: t.table.performedOn,
    align: 'center',
    render: (row) => row.performedOn,
  },
  {
    key: 'equipmentCode',
    header: t.table.equipment,
    render: (row) => optional(row.equipmentCode),
  },
  {
    key: 'historyTypeCode',
    header: t.table.historyType,
    align: 'center',
    render: (row) => codeLabel(row.historyTypeCode, PLACEHOLDER_HISTORY_TYPES),
  },
  {
    key: 'resultCode',
    header: t.table.result,
    align: 'center',
    render: (row) => codeLabel(row.resultCode, PLACEHOLDER_RESULT_CODES),
  },
  {
    key: 'nextDueOn',
    header: t.table.nextDueOn,
    align: 'center',
    render: (row) => optional(row.nextDueOn),
  },
  {
    key: 'certificateNo',
    header: t.table.certificateNo,
    render: (row) => optional(row.certificateNo),
  },
  { key: 'agencyName', header: t.table.agency, render: (row) => optional(row.agencyName) },
  { key: 'remarks', header: t.table.remarks, render: (row) => optional(row.remarks) },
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
    <div className="wide-table gauge-calibration-table">
      <Table
        caption={<span className="gauge-calibration-table-caption">{t.panes.list}</span>}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.calibrationId)}
        density="compact"
        empty={<EmptyState size="sm" live title={t.table.emptyTitle} description={t.table.empty} />}
      />
    </div>
  );
};
