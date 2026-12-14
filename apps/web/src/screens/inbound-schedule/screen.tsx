import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';

import { plantToday } from '../../patterns/plant-time';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { useSession } from '../../patterns/session';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { toWebAccess } from '../../patterns/web-access';
import { ErpRefreshButton } from '../erp-inbound/erp-refresh-button';
import { CustomsClearanceAction } from '../erp-purchase-order/customs-clearance-action';
import { useCodeLookup } from '../erp-purchase-order/lookups';
import { isForeignOrder } from '../erp-purchase-order/types';
import { excessTabHref, readLegacyExcessEntry, type ExcessEntry } from './excess-entry';
import { excessesByLine } from './excess-match';
import {
  EXCESS_PAGE_SIZE,
  excessKeys,
  isExcessUnavailable,
  useUnallocatedLines,
} from './excess-queries';
import type { UnallocatedLine } from './excess-types';
import { ScheduleFilterBar } from './filter-bar';
import {
  clearFilter,
  DEFAULT_FILTERS,
  LIST_PAGE_SIZE,
  LIST_PAGE_SIZES,
  readFilters,
  readPage,
  readPageSize,
  toFilterQuery,
  toSearchParams,
  type ScheduleFilters,
} from './filters';
import { LoadErrorBanner } from './load-error-banner';
import { WORK_RECORD_PATH } from './lot-row';
import {
  describeReference,
  toReference,
  useItemNames,
  usePlantOptions,
  useStorageLocationNames,
  type LookupResult,
} from './lookups';
import { PageNav } from './page-nav';
import { readInboundLotEntry, readLotEntry } from './post-entry';
import {
  isProgressUnavailable,
  useInboundLotFirstLot,
  useInboundProgress,
} from './progress-queries';
import { QuickLookupBar, QuickToggles } from './quick-lookup-bar';
import { toPageView } from './pagination';
import {
  defaultPeriod,
  readPeriod,
  toPeriodQuery,
  validatePeriod,
  type PeriodInput,
} from './period';
import { LineTable } from './line-table';
import { OrderTable } from './order-table';
import { scheduleKeys, usePurchaseOrderLines, usePurchaseOrderSummaries } from './queries';
import { progressByLine } from './stage';
import type {
  InboundScheduleLine,
  PurchaseOrderSummary,
  PurchaseOrderSummaryQuery,
  SelectOption,
} from './types';

const t = messages.inboundSchedule;
const INBOUND_SCHEDULE_PATH = '/logistics/inbound-schedule';
const ERP_SYNC_PATH = '/master-data/integration-sync';

const EMPTY_ROWS: PurchaseOrderSummary[] = [];
const EMPTY_LINES: InboundScheduleLine[] = [];
const NO_ITEM_IDS: readonly number[] = [];
const NO_EXCESSES: UnallocatedLine[] = [];
const PO_CLEARED = 'none';

export { LIST_PAGE_SIZE };

const toSelectOptions = (lookup: LookupResult): SelectOption[] =>
  lookup.entries.map((entry) => ({
    value: entry.value,
    label: entry.isActive ? entry.label : `${entry.label}${t.values.inactiveSuffix}`,
  }));

export const InboundScheduleScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const { splitRef, aboveRef } = useFitToViewport();
  const { session } = useSession();
  const queryClient = useQueryClient();
  const split = usePaneSplit('omf-mes:inbound-schedule:split');
  const layout = useSplitOrientation('omf-mes:inbound-schedule:split-orientation');
  const isStacked = layout.orientation === 'column';

  const today = plantToday();
  const fallbackPeriod = useMemo<PeriodInput>(() => defaultPeriod(today), [today]);
  const period = useMemo<PeriodInput>(
    () => readPeriod(searchParams, fallbackPeriod),
    [searchParams, fallbackPeriod],
  );
  const filters = useMemo<ScheduleFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);

  const periodReason = filters.overdueOnly ? null : validatePeriod(period);
  const inboundLotEntry = readInboundLotEntry(searchParams);
  const inboundLotLot = useInboundLotFirstLot(inboundLotEntry);
  const resolvingInboundLot = inboundLotEntry !== null && inboundLotLot.isPending;
  const lotEntry = readLotEntry(searchParams) ?? inboundLotLot.data ?? null;
  const listQuery: PurchaseOrderSummaryQuery | null = resolvingInboundLot
    ? null
    : lotEntry !== null
      ? { lotId: lotEntry, openOnly: false, size: pageSize }
      : periodReason === null
        ? {
            ...(filters.overdueOnly ? {} : toPeriodQuery(period)),
            ...toFilterQuery(filters),
            ...(page > 1 ? { page } : {}),
            size: pageSize,
          }
        : null;

  const list = usePurchaseOrderSummaries(listQuery);
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: t.listCollapse,
    expandLabel: t.listExpand,
    detail: split.detail,
    layout: layout.control,
    count: list.data?.page.total,
  };
  const rows = list.data?.items ?? EMPTY_ROWS;

  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const poParam = Number(searchParams.get('po') ?? '');
  const selectedOrder =
    rows.find((row) => row.purchaseOrderId === poParam) ??
    (rows.length === 1 && searchParams.get('po') !== PO_CLEARED ? (rows[0] ?? null) : null);
  const lines = usePurchaseOrderLines(selectedOrder?.purchaseOrderId ?? null);
  const access = toWebAccess(session?.permissions);
  const isForeign = selectedOrder !== null && isForeignOrder(selectedOrder);
  const customsAction =
    selectedOrder !== null &&
    isForeign &&
    (access.allows(INBOUND_SCHEDULE_PATH) || access.allows(ERP_SYNC_PATH)) ? (
      <CustomsClearanceAction
        key={selectedOrder.purchaseOrderId}
        purchaseOrderId={selectedOrder.purchaseOrderId}
        onFetched={() => {
          void queryClient.invalidateQueries({
            queryKey: scheduleKeys.lines(selectedOrder.purchaseOrderId),
          });
        }}
      />
    ) : null;

  const openedOrderId = selectedOrder?.purchaseOrderId ?? null;
  const { detailCollapsed, toggleDetailCollapsed } = split;
  useEffect(() => {
    if (openedOrderId !== null && detailCollapsed) toggleDetailCollapsed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openedOrderId]);

  const progress = useInboundProgress(selectedOrder?.purchaseOrderId ?? null);
  const progressUnavailable = progress.isError && isProgressUnavailable(progress.error);
  const lotsByLine = useMemo(
    () => (progress.data === undefined ? undefined : progressByLine(progress.data.items)),
    [progress.data],
  );

  const plants = usePlantOptions();
  const storageLocationNameOf = useStorageLocationNames();
  const orderTypes = useCodeLookup('ORDER_TYPE');

  const appliedItemId = filters.item === '' ? null : Number(filters.item);
  const itemNames = useItemNames(appliedItemId === null ? NO_ITEM_IDS : [appliedItemId]);

  const applyQuery = (
    nextPeriod: PeriodInput,
    nextFilters: ScheduleFilters,
    nextPage = 1,
  ): void => {
    setSearchParams(toSearchParams(nextPeriod, nextFilters, nextPage, fallbackPeriod, pageSize));
  };

  const unlinkedExcesses = useUnallocatedLines({ size: EXCESS_PAGE_SIZE });
  const excessAvailable =
    unlinkedExcesses.isSuccess && !isExcessUnavailable(unlinkedExcesses.error);
  const lineRows = lines.data?.items ?? EMPTY_LINES;
  const lineExcesses = useMemo(
    () =>
      excessesByLine(
        lineRows,
        excessAvailable ? (unlinkedExcesses.data?.items ?? NO_EXCESSES) : NO_EXCESSES,
      ),
    [lineRows, excessAvailable, unlinkedExcesses.data],
  );

  const navigate = useNavigate();
  const openExcess = (entry: Partial<ExcessEntry> = {}): void => {
    void navigate(
      excessTabHref({ ...entry, purchaseOrderId: selectedOrder?.purchaseOrderId ?? null }),
    );
  };

  /** 발주를 고른다 — 조건·쪽은 그대로 두고 `po` 만 바꾼다. 앞 발주의 입고 결과·실패는 걷는다. */
  const selectOrder = (purchaseOrderId: number): void => {
    const next = toSearchParams(period, filters, page, fallbackPeriod, pageSize);
    next.set('po', String(purchaseOrderId));
    setSearchParams(next);
  };

  const clearOrder = (): void => {
    const next = toSearchParams(period, filters, page, fallbackPeriod, pageSize);
    next.set('po', PO_CLEARED);
    setSearchParams(next);
  };

  const legacyExcess = readLegacyExcessEntry(searchParams);
  if (legacyExcess !== null) return <Navigate to={excessTabHref(legacyExcess)} replace />;

  return (
    <>
      {list.isError && (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      )}

      <section ref={aboveRef} className="pane po-board-filter" aria-label={t.panes.filter}>
        <ScheduleFilterBar
          appliedPeriod={period}
          appliedFilters={filters}
          fallbackPeriod={fallbackPeriod}
          plantOptions={toSelectOptions(plants)}
          chipNames={{
            plant: describeReference(
              toReference(plants, filters.plant === '' ? null : Number(filters.plant)),
            ),
            item: appliedItemId === null ? '' : describeReference(itemNames.of(appliedItemId)),
          }}
          onSearch={(nextPeriod, nextFilters) => {
            applyQuery(nextPeriod, nextFilters);
          }}
          onRemoveFilter={(key) => {
            applyQuery(period, clearFilter(filters, key));
          }}
          onReset={() => {
            applyQuery(fallbackPeriod, DEFAULT_FILTERS);
          }}
          quick={
            <QuickLookupBar
              appliedPeriod={period}
              appliedFilters={filters}
              onApply={(nextPeriod, nextFilters) => {
                applyQuery(nextPeriod, nextFilters);
              }}
            />
          }
          quickMore={
            <QuickToggles
              appliedPeriod={period}
              appliedFilters={filters}
              today={today}
              fallbackPeriod={fallbackPeriod}
              onApply={(nextPeriod, nextFilters) => {
                applyQuery(nextPeriod, nextFilters);
              }}
            />
          }
        />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inbound-schedule-split${isStacked ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section className="pane po-board-pane" aria-label={t.panes.orders}>
          <PaneListHead title={t.panes.orders} collapse={listCollapse}>
            {/* ERP 구매발주를 바로 받고 목록 · 고른 발주의 라인을 다시 읽는다. */}
            <ErpRefreshButton target="purchaseOrder" reloadKey={scheduleKeys.all} />
          </PaneListHead>
          {!list.isError && (
            <>
              <OrderTable
                rows={rows}
                isLoading={(list.isPending && listQuery !== null) || resolvingInboundLot}
                hasQuery={listQuery !== null || resolvingInboundLot}
                isBeyondLast={pageView.isBeyondLast}
                today={today}
                selectedId={selectedOrder?.purchaseOrderId ?? null}
                onSelect={selectOrder}
                onClearSelection={clearOrder}
                onFirstPage={() => {
                  applyQuery(period, filters);
                }}
                sort={filters.sort}
                orderTypeNameOf={orderTypes.nameOf}
                onSortChange={(next) => {
                  const nextParams = toSearchParams(
                    period,
                    { ...filters, sort: next },
                    1,
                    fallbackPeriod,
                    pageSize,
                  );
                  const po = searchParams.get('po');
                  if (po !== null) nextParams.set('po', po);
                  setSearchParams(nextParams);
                }}
              />
              {listQuery !== null && !list.isPending && (
                <PageNav
                  view={pageView}
                  onChange={(nextPage) => {
                    applyQuery(period, filters, nextPage);
                  }}
                  sizes={LIST_PAGE_SIZES}
                  onChangeSize={(nextSize) => {
                    setSearchParams(toSearchParams(period, filters, 1, fallbackPeriod, nextSize));
                  }}
                />
              )}
            </>
          )}
        </section>

        <PaneSplitter
          label={t.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {isStacked && (
          <PaneHeightSplitter
            label={messages.common.inspectionHub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <section className="pane po-board-pane" aria-label={t.panes.lines}>
          {lines.isError ? (
            <LoadErrorBanner
              error={lines.error}
              onRetry={() => {
                void lines.refetch();
              }}
            />
          ) : (
            <LineTable
              order={selectedOrder}
              rows={lineRows}
              isLoading={lines.isPending}
              storageLocationNameOf={storageLocationNameOf}
              matchedItemId={appliedItemId}
              lineExcesses={lineExcesses}
              onOpenExcess={openExcess}
              {...(progressUnavailable || lotsByLine === undefined ? {} : { lots: lotsByLine })}
              progressFailed={progress.isError && !progressUnavailable}
              canOpenWorkRecord={access.allows(WORK_RECORD_PATH)}
              showCustomsClearance={isForeign}
              linesAction={customsAction}
            />
          )}
        </section>
      </div>
    </>
  );
};
