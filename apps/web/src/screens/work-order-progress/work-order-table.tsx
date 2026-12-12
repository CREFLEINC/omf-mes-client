import {
  AlertBanner,
  Button,
  type Column,
  EmptyState,
  type SortState as TableSortState,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { FitLine } from '../../patterns/fit-line';
import { formatPlantShortDateTime } from '../../patterns/plant-time';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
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
  'itemName',
  'process',
  'shift',
  'goodQty',
  'defectQty',
  'holdQty',
  'scrapQty',
  'reworkQty',
  'plannedEndAt',
]);

const qtyCell = (text: string) =>
  text === '0' ? <span className="work-order-progress-zero">{text}</span> : text;

export const WorkOrderTable = ({
  rows,
  sort,
  period,
  isLoading,
  isError,
  itemLabel,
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
      align: 'center',
      sortable: sortable('plannedStartAt'),
      render: (row) => formatPlantShortDateTime(row.plannedStartAt) ?? row.plannedStartAtText,
    },
    {
      key: 'workOrderNo',
      header: t.columns.workOrderNo,
      sortable: sortable('workOrderNo'),
      render: (row) => (
        <Button
          aria-label={t.select(row.workOrderNo)}
          aria-current={row.workOrderId === selectedWorkOrderId ? 'true' : undefined}
          className={ROW_PICK_CLASS}
          variant="text"
          onClick={() => {
            onSelect(row.workOrderId);
          }}
        >
          {row.workOrderNo}
        </Button>
      ),
    },
    {
      key: 'productionLine',
      header: t.columns.productionLine,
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
      render: (row) => splitCodeName(itemLabel(row.itemIdText), t.blank).code,
    },
    {
      key: 'itemName',
      header: t.columns.itemName,
      render: (row) => (
        <FitLine
          className="work-order-progress-item-name"
          text={splitCodeName(itemLabel(row.itemIdText), t.blank).name}
        />
      ),
    },
    {
      key: 'process',
      header: t.columns.process,
      align: 'center',
      render: (row) => row.processText,
    },
    {
      key: 'shift',
      header: t.columns.shift,
      align: 'center',
      render: (row) => (row.shiftIdText == null ? t.blank : shiftLabel(row.shiftIdText)),
    },
    {
      key: 'orderQty',
      header: t.columns.orderQty,
      align: 'end',
      render: (row) => row.orderQtyText,
    },
    {
      key: 'goodQty',
      header: t.columns.goodQty,
      align: 'end',
      render: (row) => qtyCell(row.goodQtyText),
    },
    {
      key: 'defectQty',
      header: t.columns.defectQty,
      align: 'end',
      render: (row) => qtyCell(row.defectQtyText),
    },
    ...(rows.some((row) => row.hasHoldQty)
      ? [
          {
            key: 'holdQty',
            header: t.columns.holdQty,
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
            align: 'end',
            render: (row) => qtyCell(row.reworkQtyText),
          } satisfies Column<WorkOrderRow>,
        ]
      : []),
    {
      key: 'achievementRate',
      header: t.columns.achievementRate,
      align: 'end',
      sortable: sortable('achievementRate'),
      render: (row) => row.achievementRateText,
    },
    {
      key: 'statusCode',
      header: t.columns.statusCode,
      align: 'center',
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

      <div
        className={compact ? 'work-order-progress-table is-compact' : 'work-order-progress-table'}
        {...rowPickHandlers}
      >
        <Table
          density="compact"
          caption={t.title}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.workOrderId)}
          sort={toTableSort(sort)}
          onSortChange={(next) => {
            onSort(next === null ? sort.key : (next.key as SortKey));
          }}
          empty={<EmptyState title={t.empty} />}
        />
      </div>
      {footer}
    </section>
  );
};
