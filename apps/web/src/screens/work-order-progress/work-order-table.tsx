import {
  AlertBanner,
  type Column,
  EmptyState,
  type SortState as TableSortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { FitLine } from '../../patterns/fit-line';
import { ListTable } from '../../patterns/list-table';
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import { splitCodeName } from '../../patterns/split-code-name';

import type { PeriodInput } from './period';
import type { WorkOrderRow } from './row-view';
import { isSortKeyAllowed, type SortKey, type SortState } from './sort';
import { DelayChip, StatusChip } from './status-chips';

export interface WorkOrderTableProps {
  rows: WorkOrderRow[];
  sort: SortState;
  period: PeriodInput;
  isLoading: boolean;
  isError: boolean;
  itemLabel: (itemIdText: string) => string;
  itemSpec?: (itemIdText: string) => string | null;
  lineLabel: (lineIdText: string) => string;
  statusLabel: (statusCode: string) => string;
  shiftLabel?: (shiftIdText: string) => string;
  onSort: (key: SortKey) => void;
  onSelect: (workOrderId: number) => void;
  selectedWorkOrderId?: number | null;
  footer?: ReactNode;
  head?: ReactNode;
  compact?: boolean;
}

const toTableSort = (sort: SortState): TableSortState => ({
  key: sort.key,
  direction: sort.direction === 'desc' ? 'descending' : 'ascending',
});

const COMPACT_HIDDEN = new Set([
  'process',
  'shift',
  'goodQty',
  'defectQty',
  'holdQty',
  'scrapQty',
  'reworkQty',
  'plannedEndAt',
]);

const LIST_COLUMNS_KEY = 'omf-mes:work-order-progress:columns:list';
const COMPACT_COLUMNS_KEY = 'omf-mes:work-order-progress:columns:list:compact';

const qtyCell = (text: string) =>
  text === '0' ? <span className="work-order-progress-zero">{text}</span> : text;

export const WorkOrderTable = ({
  rows,
  sort,
  period,
  isLoading,
  isError,
  itemLabel,
  itemSpec = () => null,
  lineLabel,
  statusLabel,
  shiftLabel = (shiftIdText) => shiftIdText,
  onSort,
  onSelect,
  selectedWorkOrderId = null,
  footer,
  head,
  compact = false,
}: WorkOrderTableProps) => {
  const t = messages.workOrderProgress.list;

  const sortable = (key: SortKey): boolean => isSortKeyAllowed(key, period);

  const allColumns: Column<WorkOrderRow>[] = [
    {
      key: 'plannedStartAt',
      header: t.columns.plannedStartAt,
      width: '116px',
      align: 'center',
      sortable: sortable('plannedStartAt'),
      render: (row) => formatPlantShortDateTime(row.plannedStartAt) ?? row.plannedStartAtText,
    },
    {
      key: 'workOrderNo',
      header: t.columns.workOrderNo,
      width: '152px',
      sortable: sortable('workOrderNo'),
      render: (row) => row.workOrderNo,
    },
    {
      key: 'productionLine',
      header: t.columns.productionLine,
      width: '112px',
      render: (row) => {
        if (row.productionLineIdText === null) return t.blank;

        const { code, name } = splitCodeName(lineLabel(row.productionLineIdText), '');
        return (
          <FitLine className="work-order-progress-line-name" text={name === '' ? code : name} />
        );
      },
    },
    {
      key: 'itemId',
      header: t.columns.itemCode,
      width: '140px',
      render: (row) => splitCodeName(itemLabel(row.itemIdText), t.blank).code,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      render: (row) => <FitLine text={splitCodeName(itemLabel(row.itemIdText), t.blank).name} />,
    },
    {
      key: 'itemSpec',
      header: t.columns.itemSpec,
      render: (row) => (
        <FitLine
          className="work-order-progress-item-name"
          text={itemSpec(row.itemIdText) ?? t.blank}
        />
      ),
    },
    {
      key: 'process',
      header: t.columns.process,
      width: '76px',
      align: 'center',
      render: (row) => row.processText,
    },
    {
      key: 'shift',
      header: t.columns.shift,
      width: '64px',
      align: 'center',
      render: (row) => (row.shiftIdText == null ? t.blank : shiftLabel(row.shiftIdText)),
    },
    {
      key: 'orderQty',
      header: t.columns.orderQty,
      width: '56px',
      align: 'end',
      render: (row) => row.orderQtyText,
    },
    {
      key: 'goodQty',
      header: t.columns.goodQty,
      width: '56px',
      align: 'end',
      render: (row) => qtyCell(row.goodQtyText),
    },
    {
      key: 'defectQty',
      header: t.columns.defectQty,
      width: '56px',
      align: 'end',
      render: (row) => qtyCell(row.defectQtyText),
    },
    {
      key: 'defectRate',
      header: t.columns.defectRate,
      width: '72px',
      align: 'end',
      render: (row) => row.defectRateText,
    },
    ...(rows.some((row) => row.hasHoldQty)
      ? [
          {
            key: 'holdQty',
            header: t.columns.holdQty,
            width: '56px',
            align: 'end',
            render: (row) => qtyCell(row.holdQtyText),
          } satisfies Column<WorkOrderRow>,
        ]
      : []),
    ...(rows.some((row) => row.hasScrapQty)
      ? [
          {
            key: 'scrapQty',
            header: t.columns.scrapQty,
            width: '72px',
            align: 'end',
            render: (row) => qtyCell(row.scrapQtyText),
          } satisfies Column<WorkOrderRow>,
        ]
      : []),
    ...(rows.some((row) => row.hasReworkQty)
      ? [
          {
            key: 'reworkQty',
            header: t.columns.reworkQty,
            width: '72px',
            align: 'end',
            render: (row) => qtyCell(row.reworkQtyText),
          } satisfies Column<WorkOrderRow>,
        ]
      : []),
    {
      key: 'achievementRate',
      header: t.columns.achievementRate,
      width: '80px',
      align: 'end',
      sortable: sortable('achievementRate'),
      render: (row) => row.achievementRateText,
    },
    {
      key: 'statusCode',
      header: t.columns.statusCode,
      width: compact ? '176px' : '104px',
      sortable: sortable('statusCode'),
      render: (row) =>
        compact ? (
          <span className="work-order-progress-status-chips">
            <StatusChip label={statusLabel(row.statusCode)} statusCode={row.statusCode} />
            {row.delay === 'delayed' && <DelayChip delay="delayed" />}
          </span>
        ) : (
          <StatusChip label={statusLabel(row.statusCode)} statusCode={row.statusCode} />
        ),
    },
    {
      key: 'plannedEndAt',
      header: t.columns.plannedEndAt,
      width: '116px',
      align: 'center',
      render: (row) => {
        const text = formatPlantShortDateTime(row.plannedEndAt) ?? row.plannedEndAtText;
        return row.delay === 'delayed' ? (
          <span className="work-order-progress-late">{text}</span>
        ) : (
          text
        );
      },
    },
  ];

  const columns = compact
    ? allColumns.filter((column) => !COMPACT_HIDDEN.has(column.key))
    : allColumns;
  const columnsKey = compact ? COMPACT_COLUMNS_KEY : LIST_COLUMNS_KEY;

  if (isError) {
    return (
      <section className="pane po-board-pane work-order-progress-pane" aria-label={t.title}>
        {head}
        <div className="banner-slot">
          <AlertBanner variant="error">{t.loadError}</AlertBanner>
        </div>
      </section>
    );
  }

  return (
    <section className="pane po-board-pane work-order-progress-pane" aria-label={t.title}>
      {head}
      {isLoading && <p role="status">{t.loading}</p>}

      <ListTable
        key={columnsKey}
        label={t.title}
        storageKey={columnsKey}
        className={compact ? 'work-order-progress-table is-compact' : 'work-order-progress-table'}
        columns={columns}
        rows={rows}
        getRowId={(row) => String(row.workOrderId)}
        pick={{
          currentId: selectedWorkOrderId === null ? null : String(selectedWorkOrderId),
          onPick: (row) => {
            onSelect(row.workOrderId);
          },
          columnKey: 'workOrderNo',
          label: (row) => t.select(row.workOrderNo),
        }}
        sort={toTableSort(sort)}
        onSortChange={(next) => {
          onSort(next === null ? sort.key : (next.key as SortKey));
        }}
        empty={<EmptyState title={t.empty} />}
      />
      {footer}
    </section>
  );
};
