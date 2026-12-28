import { EmptyState, Skeleton, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { CutHint } from '../../patterns/cut-hint';
import { ListTable } from '../../patterns/list-table';

import type { GroupBy } from './filters';
import { formatCount, formatDecimal, type DistributionRow } from './types';

const t = messages.downtimeSummary;

const firstHeader = (groupBy: GroupBy): string => {
  switch (groupBy) {
    case 'REASON':
      return t.table.reasonCode;
    case 'EQUIPMENT':
      return t.table.equipmentCode;
    case 'PERIOD':
      return t.table.periodStart;
  }
};

const captionOf = (groupBy: GroupBy): string => {
  switch (groupBy) {
    case 'REASON':
      return t.table.reasonCaption;
    case 'EQUIPMENT':
      return t.table.equipmentCaption;
    case 'PERIOD':
      return t.table.periodCaption;
  }
};

const optional = (value: number | null, format: (value: number) => string): string =>
  value === null ? t.table.notAvailable : format(value);

export const columnsOf = (groupBy: GroupBy): Column<DistributionRow>[] => [
  {
    key: 'label',
    header: firstHeader(groupBy),
    align: 'center',
    ...(groupBy === 'PERIOD' ? { align: 'center' as const } : {}),
    render: (row) => row.label,
  },
  {
    key: 'count',
    header: t.table.count,
    width: '88px',
    align: 'center',
    render: (row) => formatCount(row.count),
    sortable: true,
    sortAccessor: (row) => row.count,
  },
  {
    key: 'totalMinutes',
    header: t.table.totalMinutes,
    width: '104px',
    align: 'center',
    render: (row) => formatCount(row.totalMinutes),
    sortable: true,
    sortAccessor: (row) => row.totalMinutes,
  },
  {
    key: 'averageMinutes',
    header: t.table.averageMinutes,
    width: '96px',
    align: 'center',
    render: (row) => optional(row.averageMinutes, formatDecimal),
  },
  {
    key: 'sharePercent',
    header: t.table.sharePercent,
    width: '88px',
    align: 'center',
    render: (row) =>
      row.sharePercent === null ? t.table.notAvailable : `${formatDecimal(row.sharePercent)}%`,
  },
];

export interface DistributionTableProps {
  rows: DistributionRow[];
  groupBy: GroupBy;
  isLoading: boolean;
  hasQuery: boolean;
}

export const DistributionTable = ({
  rows,
  groupBy,
  isLoading,
  hasQuery,
}: DistributionTableProps) => {
  if (isLoading) return <Skeleton variant="rect" height="12rem" />;

  if (!hasQuery) return null;

  const columns = columnsOf(groupBy).map((column) =>
    column.key === 'label'
      ? {
          ...column,
          render: (row: DistributionRow) => (
            <CutHint className="cut-hint-text" text={row.label}>
              {row.label}
            </CutHint>
          ),
        }
      : column,
  );

  return (
    <>
      <p className="pane-lead">{captionOf(groupBy)}</p>
      <ListTable
        label={t.panes.detail}
        storageKey="omf-mes:downtime-summary:columns:distribution"
        columns={columns}
        rows={rows}
        getRowId={(row) => row.key}
        empty={<EmptyState size="sm" live title={t.table.emptyTitle} description={t.table.empty} />}
      />
    </>
  );
};
