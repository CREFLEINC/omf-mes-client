import { Checkbox, Chip, type Column, EmptyState, SkeletonText, Table } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { splitCodeName } from '../../patterns/split-code-name';
import { PageNav } from '../work-order/page-nav';
import type { WorkOrderPageView } from '../work-order/pagination';
import type { ConsumptionBlockCode } from './queries';

const t = messages.workOrderClose.candidateList;

export interface WorkOrderCloseCandidateRow {
  workOrderId: number;
  workOrderNo: string;
  plannedStartLabel: string;
  itemLabel: string | null;
  statusLabel: string;
  quantityLabel: string;
  goodQtyLabel: string;
  achievementLabel: string;
  judgmentLabel: string;
  judgmentCode?: 'NORMAL' | 'UNDER' | 'OVER' | null;
  finalizeChip?: 'FINALIZED' | 'NOT_FINALIZED';
  consumptionChip?: ConsumptionBlockCode;
}

export interface WorkOrderCloseCandidateListPaneProps {
  rows: WorkOrderCloseCandidateRow[];
  selectedWorkOrderId: number | null;
  isLoading: boolean;
  loadError: ReactNode;
  page: WorkOrderPageView;
  onSelect: (workOrderId: number) => void;
  onChangePage: (page: number) => void;
  pageSizes?: readonly number[];
  onChangePageSize?: (size: number) => void;
  variant?: 'close' | 'closed' | 'notFinalized' | 'consumptionMismatch';
  head?: ReactNode;
  plannedStartSort?: { direction: 'asc' | 'desc'; onToggle: () => void };
  check?: {
    checkedIds: ReadonlySet<number>;
    onToggle: (row: WorkOrderCloseCandidateRow, checked: boolean) => void;
    onToggleAll: (rows: readonly WorkOrderCloseCandidateRow[], checked: boolean) => void;
  };
}

export const isBatchCheckable = (row: WorkOrderCloseCandidateRow): boolean =>
  row.judgmentCode !== undefined && row.judgmentCode !== null;

const itemLabel = (value: WorkOrderCloseCandidateRow['itemLabel']): string =>
  value === null || value.trim() === '' ? t.values.missingItem : value;

export const WorkOrderCloseCandidateListPane = ({
  rows,
  selectedWorkOrderId,
  isLoading,
  loadError,
  page,
  onSelect,
  onChangePage,
  pageSizes,
  onChangePageSize,
  variant = 'close',
  head,
  check,
  plannedStartSort,
}: WorkOrderCloseCandidateListPaneProps) => {
  const copy =
    variant === 'closed'
      ? messages.workOrderClose.closedCandidateList
      : variant === 'notFinalized'
        ? messages.workOrderClose.notFinalizedCandidateList
        : variant === 'consumptionMismatch'
          ? messages.workOrderClose.consumptionMismatchCandidateList
          : t;
  const batch = messages.workOrderClose.batch;
  const checkableRows = rows.filter(isBatchCheckable);
  const checkedOnPage = checkableRows.filter((row) => check?.checkedIds.has(row.workOrderId));
  const checkColumn: Column<WorkOrderCloseCandidateRow>[] =
    check === undefined
      ? []
      : [
          {
            key: 'check',
            align: 'center',
            header: (
              <Checkbox
                aria-label={batch.checkAll}
                checked={checkableRows.length > 0 && checkedOnPage.length === checkableRows.length}
                indeterminate={
                  checkedOnPage.length > 0 && checkedOnPage.length < checkableRows.length
                }
                disabled={checkableRows.length === 0}
                onChange={(event) => check.onToggleAll(checkableRows, event.target.checked)}
              />
            ),
            render: (row) => (
              <Checkbox
                aria-label={batch.check(row.workOrderNo)}
                checked={check.checkedIds.has(row.workOrderId)}
                disabled={!isBatchCheckable(row)}
                onChange={(event) => check.onToggle(row, event.target.checked)}
              />
            ),
          },
        ];
  const columns: Column<WorkOrderCloseCandidateRow>[] = [
    ...checkColumn,
    {
      key: 'plannedStart',
      header: t.fields.plannedStart,
      align: 'center',
      sortable: plannedStartSort !== undefined,
      render: (row) => (
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-label={t.actions.select(row.workOrderNo)}
          aria-current={selectedWorkOrderId === row.workOrderId ? true : undefined}
          onClick={() => {
            onSelect(row.workOrderId);
          }}
        >
          {row.plannedStartLabel}
        </button>
      ),
    },
    {
      key: 'item',
      header: t.fields.itemCode,
      render: (row) => splitCodeName(itemLabel(row.itemLabel), t.values.unknown).code,
    },
    {
      key: 'itemName',
      header: t.fields.itemName,
      render: (row) => {
        const name = splitCodeName(itemLabel(row.itemLabel), t.values.unknown).name;
        return (
          <CutHint className="cut-hint-text work-order-close-list-item-name" text={name}>
            {name}
          </CutHint>
        );
      },
    },
    {
      key: 'statusLabel',
      header: t.fields.status,
      align: 'center',
      render: (row) =>
        row.finalizeChip === undefined ? (
          row.statusLabel
        ) : (
          <span className="work-order-close-status-cell">
            {row.statusLabel}
            {row.consumptionChip !== undefined && row.finalizeChip === 'NOT_FINALIZED' ? (
              <Chip
                variant="status"
                size="sm"
                status={row.consumptionChip === 'CONSUMPTION_MISMATCH' ? 'error' : 'warning'}
              >
                {t.consumptionChips[row.consumptionChip]}
              </Chip>
            ) : (
              <Chip
                variant="status"
                size="sm"
                status={row.finalizeChip === 'FINALIZED' ? 'idle' : 'warning'}
              >
                {row.finalizeChip === 'FINALIZED'
                  ? t.finalizeChips.finalized
                  : t.finalizeChips.notFinalized}
              </Chip>
            )}
          </span>
        ),
    },
    { key: 'quantityLabel', header: t.fields.quantity, align: 'end' },
    { key: 'goodQtyLabel', header: t.fields.goodQty, align: 'end' },
    { key: 'achievementLabel', header: t.fields.achievementRate, align: 'end' },
    { key: 'judgmentLabel', header: t.fields.judgment, align: 'center' },
  ];

  if (loadError !== null && loadError !== undefined) {
    return (
      <section className="pane" aria-label={copy.pane}>
        {head}
        {loadError}
      </section>
    );
  }

  if (isLoading) {
    return (
      <section className="pane" aria-label={copy.pane}>
        {head}
        <div role="status" aria-label={copy.loading}>
          <SkeletonText lines={3} />
        </div>
      </section>
    );
  }

  return (
    <section className="pane work-order-close-list-pane" aria-label={copy.pane}>
      {head ?? <h2 className="pane-title">{copy.pane}</h2>}
      <div className="wide-table work-order-close-table" {...rowPickHandlers}>
        <Table
          density="compact"
          caption={<span className="work-order-close-table-caption">{copy.pane}</span>}
          columns={columns}
          rows={rows}
          getRowId={(row) => String(row.workOrderId)}
          sort={
            plannedStartSort === undefined
              ? null
              : {
                  key: 'plannedStart',
                  direction: plannedStartSort.direction === 'desc' ? 'descending' : 'ascending',
                }
          }
          onSortChange={() => plannedStartSort?.onToggle()}
          empty={
            <EmptyState
              size="sm"
              live
              title={page.isBeyondLast ? copy.empty.beyondTitle : copy.empty.title}
              description={
                page.isBeyondLast ? copy.empty.beyondDescription : copy.empty.description
              }
            />
          }
        />
      </div>
      <PageNav
        view={page}
        onChange={onChangePage}
        sizes={pageSizes}
        onChangeSize={onChangePageSize}
      />
    </section>
  );
};
