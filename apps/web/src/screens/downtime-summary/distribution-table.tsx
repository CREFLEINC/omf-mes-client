import { EmptyState, Skeleton, Table, type Column } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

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
  { key: 'label', header: firstHeader(groupBy), render: (row) => row.label },
  {
    key: 'count',
    header: t.table.count,
    align: 'end',
    render: (row) => formatCount(row.count),
    sortable: true,
    sortAccessor: (row) => row.count,
  },
  {
    key: 'totalMinutes',
    header: t.table.totalMinutes,
    align: 'end',
    render: (row) => formatCount(row.totalMinutes),
    sortable: true,
    sortAccessor: (row) => row.totalMinutes,
  },
  {
    key: 'averageMinutes',
    header: t.table.averageMinutes,
    align: 'end',
    render: (row) => optional(row.averageMinutes, formatDecimal),
  },
  {
    key: 'sharePercent',
    header: t.table.sharePercent,
    align: 'end',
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

  return (
    <div className="wide-table downtime-summary-table">
      <Table
        columns={columnsOf(groupBy)}
        rows={rows}
        getRowId={(row) => row.key}
        caption={captionOf(groupBy)}
        density="compact"
        empty={<EmptyState size="sm" live title={t.table.emptyTitle} description={t.table.empty} />}
      />
    </div>
  );
};
