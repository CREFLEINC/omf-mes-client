import {
  AlertBanner,
  Breadcrumb,
  Button,
  Checkbox,
  EmptyState,
  SkeletonText,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { formatShortDate } from '../../patterns/date-display';
import { FitLine } from '../../patterns/fit-line';
import { BulkResult, type BulkResultFilter } from '../../patterns/bulk-result';
import { itemSpecColumn } from '../../patterns/item-spec';
import { ListTable } from '../../patterns/list-table';
import { PageNav } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import { useSession } from '../../patterns/session';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { usePlantOptions, type DataScope } from '../dashboard/lookups';
import { ErpRefreshButton } from '../erp-inbound/erp-refresh-button';
import { useWorklistBulk, type BulkKind, type BulkTarget } from './bulk-actions';
import { ForbiddenNotice, isForbidden } from './forbidden-notice';
import { WorklistBulkDialog } from './bulk-dialog';
import { useItemTypeNameOf } from './code-names';
import { CreateInternalOrderDialog } from './internal-order-dialog';
import { useItemCodeNames } from './item-lookups';
import { OrderImportDialog } from './order-import-dialog';
import { useUomReferenceLookup } from './reference-lookups';
import type { ProductionOrderFact } from './types';
import { displayErpOrderNo } from './types';
import {
  DEFAULT_WORKLIST_FILTERS,
  processPath,
  readWorklistFilters,
  rememberWorklistSearch,
  toWorklistSearchParams,
} from './worklist-filters';
import { useFitToViewport } from '../../patterns/po-board';
import { WorklistFilterBar } from './worklist-filter-bar';
import { deriveWorklistState, type WorklistDerived } from './worklist-model';
import {
  isAutoReleasing,
  useRecountWhenAutoReleaseEnds,
  useWorklist,
  useWorklistCount,
  worklistKeys,
  type WorklistFilters,
} from './worklist-queries';
import { AutoReleaseMark, ProcessStateChip } from './worklist-chips';
import { sortRowsByItemCode, sortStateOf, worklistOrderOf } from './worklist-sort';

const t = messages.erpWorkOrderFlow;

const NO_SCOPES: readonly DataScope[] = [];

const hasSearchConditions = (filters: WorklistFilters): boolean =>
  filters.q !== '' ||
  filters.plannedFrom !== '' ||
  filters.plannedTo !== '' ||
  filters.item !== '' ||
  filters.plant !== '';

const quantity = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 }).format(value);

export interface WorklistRow {
  fact: ProductionOrderFact;
  derived: WorklistDerived;
  uom: string;
  itemCode: string;
  itemType: string;
}

export interface ProductionOrderScreenProps {
  permissionMenuPath?: string | null;
  multiSelect?: boolean;
}

export const ProductionOrderScreen = ({
  permissionMenuPath = null,
  multiSelect = false,
}: ProductionOrderScreenProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const filters = useMemo(() => readWorklistFilters(searchParams), [searchParams]);
  const { session } = useSession();
  const plants = usePlantOptions(session?.scopes ?? NO_SCOPES, true);
  const lockedPlant =
    (session?.scopes ?? NO_SCOPES).length > 0 && plants.entries.length === 1
      ? plants.entries[0]?.value
      : undefined;
  const unitPlant = useMasterDataPlant(filters.plant);
  const plant = lockedPlant ?? (unitPlant.plantIds === null ? filters.plant : unitPlant.plantId);
  const ready = !unitPlant.isChecking;
  const list = useWorklist({ ...filters, plant }, ready);
  const actionRequiredCount = useWorklistCount('ACTION_REQUIRED', plant, filters, ready);
  const releasePendingCount = useWorklistCount('RELEASE_PENDING', plant, filters, ready);
  const allCount = useWorklistCount('ALL', plant, filters, ready);
  const beforePlanCount = useWorklistCount('BEFORE_PLAN', plant, filters, ready);
  const releasedCount = useWorklistCount('RELEASED', plant, filters, ready);
  const cancelledCount = useWorklistCount('CANCELLED', plant, filters, ready);
  const stateFilters = [
    { state: 'ALL' as const, name: t.counts.allName, count: allCount.data },
    { state: 'BEFORE_PLAN' as const, name: t.status.BEFORE_PLAN, count: beforePlanCount.data },
    {
      state: 'ACTION_REQUIRED' as const,
      name: t.status.ACTION_REQUIRED,
      count: actionRequiredCount.data,
    },
    {
      state: 'RELEASE_PENDING' as const,
      name: t.status.RELEASE_PENDING,
      count: releasePendingCount.data,
    },
    { state: 'RELEASED' as const, name: t.status.RELEASED, count: releasedCount.data },
    { state: 'CANCELLED' as const, name: t.status.CANCELLED, count: cancelledCount.data },
  ];
  const uoms = useUomReferenceLookup();
  const bulk = useWorklistBulk();
  const [checked, setChecked] = useState<string[]>([]);
  const [dialog, setDialog] = useState<{ kind: BulkKind; targets: BulkTarget[] } | null>(null);
  const [createInternalOpen, setCreateInternalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [resultFilter, setResultFilter] = useState<BulkResultFilter>(null);
  const [runRows, setRunRows] = useState<WorklistRow[]>([]);
  const bulkReasonId = useId();

  const facts = list.data?.items ?? [];
  useRecountWhenAutoReleaseEnds(facts.some(isAutoReleasing));
  const itemTypeNameOf = useItemTypeNameOf();
  const itemNames = useItemCodeNames(facts.map((fact) => fact.itemId));
  const outcomes = new Map((bulk.run?.outcomes ?? []).map((item) => [item.id, item]));
  const toRow = (fact: ProductionOrderFact): WorklistRow => {
    const item = itemNames.get(fact.itemId);
    const uom = uoms.entries.find((option) => option.value === String(fact.uomId))?.label ?? '';
    return {
      fact,
      derived: deriveWorklistState(fact),
      uom,
      itemCode: item?.itemCode ?? '',
      itemType: item === undefined ? '' : itemTypeNameOf(item.itemTypeCode),
    };
  };
  const liveRows = facts.map(toRow);
  const showingResultRows = resultFilter !== null;
  const { splitRef: listPaneRef, aboveRef: filterPaneRef } = useFitToViewport(
    `${String(multiSelect)}-${String(checked.length > 0)}-${String(showingResultRows)}`,
  );
  const activeResultFilter = resultFilter;
  const unsortedRows =
    resultFilter === null
      ? liveRows
      : runRows
          .filter(
            (row) => outcomes.get(String(row.fact.productionOrderId))?.status === resultFilter,
          )
          .map(
            (row) =>
              liveRows.find((live) => live.fact.productionOrderId === row.fact.productionOrderId) ??
              row,
          );
  const rows = sortRowsByItemCode(unsortedRows, filters.order);

  const apply = (next: WorklistFilters) => {
    bulk.clear();
    setResultFilter(null);
    setChecked([]);
    const params = toWorklistSearchParams(
      lockedPlant === undefined && unitPlant.plantIds === null ? next : { ...next, plant: '' },
    );
    rememberWorklistSearch(params);
    setSearchParams(params);
  };
  useOnMasterDataPlantChange(unitPlant, () => apply({ ...filters, plant: '', item: '', page: 1 }));
  const checkedRows = liveRows.filter((row) =>
    checked.includes(String(row.fact.productionOrderId)),
  );
  const targets: BulkTarget[] = checkedRows.map((row) => ({
    productionOrderId: row.fact.productionOrderId,
    productionOrderNo: row.fact.productionOrderNo,
    displayNumber: displayErpOrderNo(row.fact),
    plantId: row.fact.plantId,
  }));
  const bulkReason = bulk.isRunning
    ? t.bulk.reasons.running
    : targets.length === 0
      ? t.bulk.reasons.noneChecked
      : null;

  const hasPlanQuantities = facts.some(
    (fact) =>
      fact.confirmedPlanQty !== undefined ||
      fact.draftPlanQty !== undefined ||
      fact.remainingQty !== undefined,
  );

  const hasSupplyQuantities = facts.some(
    (fact) => fact.producedQty !== undefined || fact.openWorkOrderQty !== undefined,
  );
  const hiddenColumns = [
    ...(hasPlanQuantities ? ['dueDate', 'pending'] : ['planQty', 'remainingQty']),
    ...(hasSupplyQuantities ? [] : ['producedQty', 'openWorkOrderQty']),
  ];

  const columns: Column<WorklistRow>[] = [
    {
      key: 'plannedStartDate',
      header: t.list.columns.plannedStartDate,
      width: '136px',
      align: 'center',
      sortable: true,
      render: (row) =>
        row.fact.plannedStartDate ? (
          <time className="nowrap-cell mes-order-date" dateTime={row.fact.plannedStartDate}>
            {formatShortDate(row.fact.plannedStartDate)}
          </time>
        ) : (
          '—'
        ),
    },
    {
      key: 'orderNo',
      header: t.list.columns.orderNo,
      width: '144px',
      render: (row) => (
        <span className="mes-order-number">
          <span className="nowrap-cell mono-cell">{displayErpOrderNo(row.fact)}</span>
          {row.fact.isMesInternal && (
            <small className="field-note">{t.internalOrder.mesDirect}</small>
          )}
        </span>
      ),
    },
    {
      key: 'itemCode',
      header: t.list.columns.itemCode,
      width: '144px',
      sortable: true,
      render: (row) => <FitLine className="erp-wo-item-code" text={row.itemCode} />,
    },
    { ...itemSpecColumn<WorklistRow>((row) => ({ itemCode: row.itemCode })), width: undefined },
    {
      key: 'itemType',
      header: t.list.columns.itemType,
      width: '80px',
      align: 'center',
      render: (row) => <span className="nowrap-cell">{row.itemType}</span>,
    },
    {
      key: 'uom',
      header: t.list.columns.uom,
      width: '56px',
      render: (row) => <span className="nowrap-cell">{row.uom}</span>,
    },
    {
      key: 'orderQty',
      header: t.internalOrder.orderQtyColumn,
      width: '112px',
      align: 'end',
      render: (row) => <span className="nowrap-cell">{quantity(row.fact.orderQty)}</span>,
    },
    {
      key: 'planQty',
      header: t.list.columns.planQty,
      width: '80px',
      align: 'end',
      render: (row) => {
        const parts = [row.fact.confirmedPlanQty, row.fact.draftPlanQty].filter(
          (value): value is number => typeof value === 'number',
        );
        return (
          <span className="nowrap-cell">
            {parts.length === 0 ? '—' : quantity(parts.reduce((sum, value) => sum + value, 0))}
          </span>
        );
      },
    },
    ...(['producedQty', 'openWorkOrderQty'] as const).map((key): Column<WorklistRow> => ({
      key,
      header: t.list.columns[key],
      width: '80px',
      align: 'end',
      render: ({ fact }) => (
        <span className="nowrap-cell">{fact[key] === undefined ? '—' : quantity(fact[key])}</span>
      ),
    })),
    {
      key: 'remainingQty',
      header: t.list.columns.remainingQty,
      width: '128px',
      align: 'end',
      render: ({ fact: { remainingQty } }) =>
        typeof remainingQty === 'number' && remainingQty < 0 ? (
          <span className="nowrap-cell erp-wo-excess">
            {t.list.expectedExcess(quantity(-remainingQty))}
          </span>
        ) : (
          <span className="nowrap-cell">
            {typeof remainingQty === 'number' ? quantity(remainingQty) : '—'}
          </span>
        ),
    },
    {
      key: 'dueDate',
      header: t.list.columns.dueDate,
      width: '120px',
      align: 'center',
      render: (row) =>
        row.fact.dueDate ? (
          <time className="nowrap-cell mes-order-date" dateTime={row.fact.dueDate}>
            {row.fact.dueDate}
          </time>
        ) : (
          '—'
        ),
    },
    {
      key: 'pending',
      header: t.list.columns.pendingWorkOrders,
      width: '96px',
      align: 'end',
      render: (row) =>
        row.fact.releasePendingWorkOrderCount === null || row.fact.liveWorkOrderCount === null ? (
          ''
        ) : (
          <span className="nowrap-cell">
            {t.list.pendingWorkOrders(
              row.fact.releasePendingWorkOrderCount,
              row.fact.liveWorkOrderCount,
            )}
          </span>
        ),
    },
    {
      key: 'status',
      header: t.list.columns.status,
      width: '152px',
      render: (row) =>
        row.fact.autoWorkOrderStateCode === undefined ? (
          <ProcessStateChip state={row.derived.state} />
        ) : (
          <AutoReleaseMark
            state={row.fact.autoWorkOrderStateCode}
            errorText={row.fact.autoWorkOrderErrorText}
          />
        ),
    },
    {
      key: 'open',
      header: <span className="visually-hidden">{t.list.columns.open}</span>,
      width: '32px',
      align: 'end',
      render: () => (
        <span className="row-chevron" aria-hidden="true">
          ›
        </span>
      ),
    },
  ];
  const pageIds = rows.map((row) => String(row.fact.productionOrderId));
  const allChecked = pageIds.length > 0 && pageIds.every((id) => checked.includes(id));
  const checkColumn: Column<WorklistRow> = {
    key: 'check',
    header: (
      <Checkbox
        aria-label={t.list.checkAll}
        checked={allChecked}
        indeterminate={!allChecked && pageIds.some((id) => checked.includes(id))}
        onChange={() => setChecked(allChecked ? [] : pageIds)}
      />
    ),
    width: '48px',
    align: 'center',
    render: (row) => {
      const id = String(row.fact.productionOrderId);
      return (
        <Checkbox
          aria-label={t.list.checkRow(displayErpOrderNo(row.fact))}
          checked={checked.includes(id)}
          onChange={() =>
            setChecked(
              checked.includes(id) ? checked.filter((other) => other !== id) : [...checked, id],
            )
          }
        />
      );
    },
  };

  const writablePlants =
    session?.scopes.length && !plants.truncated
      ? plants.entries.filter(
          (entry) =>
            entry.isActive !== false &&
            (unitPlant.plantIds === null || unitPlant.plantIds.has(Number(entry.value))),
        )
      : [];
  const plantUnavailableMessage = plants.isLoading
    ? t.internalOrder.plantLoading
    : plants.isError
      ? t.internalOrder.plantFailed
      : t.internalOrder.plantMissing;

  return (
    <>
      <div className="section-heading-row production-order-heading">
        <Breadcrumb
          items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
          aria-label={messages.common.shell.breadcrumb}
        />
        <ErpRefreshButton target="productionOrder" reloadKey={worklistKeys.all} />
      </div>
      {createInternalOpen && (
        <CreateInternalOrderDialog
          plants={writablePlants}
          plantUnavailableMessage={plantUnavailableMessage}
          onClose={() => setCreateInternalOpen(false)}
          onCreated={(orderNo) => {
            rememberWorklistSearch(searchParams);
            void navigate(processPath(orderNo));
          }}
        />
      )}
      {importOpen && (
        <OrderImportDialog
          plants={writablePlants}
          plantUnavailableMessage={plantUnavailableMessage}
          onClose={() => setImportOpen(false)}
        />
      )}
      <section
        ref={filterPaneRef}
        className="pane erp-wo-filter-pane filter-field-surface"
        aria-label={t.filters.pane}
      >
        <WorklistFilterBar
          applied={{ ...filters, plant }}
          stateOptions={stateFilters.map((entry) => ({ value: entry.state, label: entry.name }))}
          plantLocked={lockedPlant !== undefined}
          itemPlantId={unitPlant.plantIds === null ? '' : unitPlant.plantId}
          onCreateInternal={() => setCreateInternalOpen(true)}
          onImportOrders={() => setImportOpen(true)}
          onSearch={(draft) => apply({ ...filters, ...draft, page: 1 })}
          onReset={() => apply({ ...DEFAULT_WORKLIST_FILTERS, order: filters.order })}
        />
      </section>
      {bulk.run?.kind === 'release' && (
        <BulkResult
          title={t.bulk.resultTitle.release}
          itemName={t.bulk.itemName}
          outcomes={bulk.run.outcomes}
          filter={resultFilter}
          onFilterChange={setResultFilter}
          onClose={() => {
            bulk.clear();
            setResultFilter(null);
          }}
        />
      )}
      {multiSelect && (
        <section className="erp-wo-selection-toolbar" aria-label={t.bulk.selectionActions}>
          <div className="erp-wo-selection-lead">
            <div className="erp-wo-selection-info" id={bulkReasonId}>
              <strong>{t.bulk.selected(checkedRows.length)}</strong>
              {bulk.isRunning && <p>{bulkReason}</p>}
            </div>
          </div>
          <div className="erp-wo-bulk-actions">
            <div className="erp-wo-action-choice">
              <Button
                aria-describedby={bulkReasonId}
                disabled={bulkReason !== null}
                onClick={() => {
                  const first = checkedRows[0];
                  if (!first) return;
                  rememberWorklistSearch(searchParams);
                  const params = new URLSearchParams({
                    orders: checkedRows.map((row) => row.fact.productionOrderNo).join(','),
                  });
                  void navigate(`${processPath(first.fact.productionOrderNo)}?${params}`);
                }}
              >
                {t.bulk.plan}
              </Button>
            </div>
            <div className="erp-wo-action-choice">
              <Button
                variant="outlined"
                title={t.bulk.releaseHelp}
                disabled={bulkReason !== null}
                loading={bulk.isRunning}
                aria-describedby={bulkReason === null ? undefined : bulkReasonId}
                onClick={() => setDialog({ kind: 'release', targets })}
              >
                {t.bulk.release}
              </Button>
            </div>
          </div>
        </section>
      )}
      <section ref={listPaneRef} className="pane erp-wo-list-pane" aria-label={t.list.pane}>
        {!showingResultRows && (
          <div className="po-board-list-head">
            <h2 className="pane-title">{t.list.pane}</h2>
            {list.data !== undefined && (
              <span className="po-board-list-count">
                {messages.common.paneList.count(list.data.page.total)}
              </span>
            )}
          </div>
        )}
        {showingResultRows && (
          <div className="section-heading-row erp-wo-result-scope">
            <h2 className="section-title">
              {t.internalOrder.bulkTargets}{' '}
              <span className="field-note">{t.process.release.count(rows.length)}</span>
            </h2>
            <Button
              size="sm"
              variant="outlined"
              onClick={() =>
                apply({
                  ...DEFAULT_WORKLIST_FILTERS,
                  plant: filters.plant,
                  order: filters.order,
                  state: 'ALL',
                  page: 1,
                })
              }
            >
              {t.internalOrder.backToAll}
            </Button>
          </div>
        )}
        {list.isError && isForbidden(list.error) ? (
          <ForbiddenNotice menuPath={permissionMenuPath} />
        ) : list.isError ? (
          <AlertBanner
            variant="error"
            title={t.list.loadFailed}
            action={
              <Button size="sm" variant="outlined" onClick={() => void list.refetch()}>
                {messages.common.retry}
              </Button>
            }
          >
            {t.list.loadFailedDescription}
          </AlertBanner>
        ) : list.isPending ? (
          <div role="status" aria-label={t.list.loading}>
            <SkeletonText lines={5} />
          </div>
        ) : (
          <>
            <ListTable
              label={t.list.caption}
              storageKey="omf-mes:production-order:columns:worklist"
              className="erp-wo-table"
              columns={columns.filter((column) => !hiddenColumns.includes(column.key))}
              rows={rows}
              getRowId={(row) => String(row.fact.productionOrderId)}
              pick={{
                currentId: null,
                onPick: (row) => {
                  rememberWorklistSearch(searchParams);
                  void navigate(processPath(row.fact.productionOrderNo));
                },
                columnKey: 'orderNo',
                label: (row) => t.list.openRow(displayErpOrderNo(row.fact)),
                role: 'link',
              }}
              lead={multiSelect ? { column: checkColumn } : undefined}
              sort={sortStateOf(filters.order)}
              onSortChange={(next) => apply({ ...filters, order: worklistOrderOf(next), page: 1 })}
              empty={
                hasSearchConditions(filters) ? (
                  <EmptyState
                    size="sm"
                    title={t.list.emptyTitle}
                    description={t.list.emptyDescription}
                    action={
                      <Button
                        size="sm"
                        variant="outlined"
                        onClick={() =>
                          apply({
                            ...DEFAULT_WORKLIST_FILTERS,
                            state: filters.state,
                            order: filters.order,
                            size: filters.size,
                          })
                        }
                      >
                        {messages.common.reset}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    size="sm"
                    title={
                      filters.state === 'ACTION_REQUIRED'
                        ? t.list.emptyActionRequiredTitle
                        : t.list.emptyTitle
                    }
                    description={
                      filters.state === 'ACTION_REQUIRED'
                        ? t.list.emptyActionRequiredDescription
                        : undefined
                    }
                  />
                )
              }
            />
            {activeResultFilter === null && (
              <PageNav
                meta={list.data.page}
                onChangePage={(page) => apply({ ...filters, page })}
                onChangeSize={(size) => apply({ ...filters, size, page: 1 })}
              />
            )}
          </>
        )}
      </section>
      {dialog !== null && (
        <WorklistBulkDialog
          kind={dialog.kind}
          targets={dialog.targets}
          forecast={bulk.forecast}
          onCancel={() => setDialog(null)}
          onConfirm={(materials) => {
            const { kind, targets: chosen } = dialog;
            setDialog(null);
            setRunRows(checkedRows);
            setResultFilter(null);
            rememberWorklistSearch(searchParams);
            void bulk.start(kind, chosen, materials).then(() => setChecked([]));
          }}
        />
      )}
    </>
  );
};
