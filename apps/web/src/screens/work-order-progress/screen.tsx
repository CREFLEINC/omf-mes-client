import { AlertBanner, Breadcrumb, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

import { BasisBar } from './basis-bar';
import { DetailPane } from './detail-pane';
import { ProgressFilterBar } from './filter-bar';
import {
  CANCELLED_STATUS,
  PAGE_SIZE,
  type ProgressFilters,
  readFilters,
  readPage,
  readSelectedWorkOrderId,
  readSort,
  readDetailTab,
  readView,
  toAppliedSearchParams,
  toProgressListQuery,
  toStatusCountQuery,
  withPage,
  withPeriod,
  withSelectedWorkOrder,
  withSort,
  withDetailTab,
  withView,
} from './filters';
import {
  useItemNames,
  useProcessLookup,
  useProductionLineLookup,
  useProductionLinePlants,
  useShiftLookup,
} from './lookups';
import { PageNav } from './page-nav';
import { workOrderCloseKeys } from '../work-order-close/queries';
import {
  plantIdQuery,
  useMasterDataPlant,
  useOnMasterDataPlantChange,
} from '../../patterns/master-data-plant';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { readPageSizeParam, toPageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import { defaultPeriod, periodDays } from './period';
import {
  useWorkOrderCrew,
  useWorkOrderDetail,
  useWorkOrderProgressList,
  useWorkOrderStatusCounts,
  workOrderProgressKeys,
} from './queries';
import { useTimelineRestDays } from './rest-days';
import { toWorkOrderRow } from './row-view';
import { type SortKey, type SortState } from './sort';
import { StatusFilter } from './status-filter';
import { useWorkOrderStatusOptions } from './status-options';
import { SummaryBar } from './summary-bar';
import { WorkOrderTimeline } from './timeline';
import { toTimelineAxis } from './timeline-model';
import { ViewToggle } from './view-toggle';
import { WorkOrderTable } from './work-order-table';

const t = messages.workOrderProgress;

export interface WorkOrderProgressScreenProps {
  now?: Date;
}

const EMPTY_CONDITIONS = {
  productionLineId: '',
  statusCode: '',
  processId: '',
  keyword: '',
  itemQ: '',
  shiftId: '',
  includeCancelled: false,
  includeBomChildren: false,
};

const TIMELINE_SORT: SortState = { key: 'plannedStartAt', direction: 'asc' };

const nextSort = (current: SortState, key: SortKey): SortState =>
  current.key === key
    ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
    : { key, direction: 'asc' };

const TABLE_SPLIT_RATIO = 0.6;
const TIMELINE_SPLIT_RATIO = 0.6;

export const WorkOrderProgressScreen = ({ now }: WorkOrderProgressScreenProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const tableSplit = usePaneSplit('omf-mes:work-order-progress:split', TABLE_SPLIT_RATIO);
  const timelineSplit = usePaneSplit(
    'omf-mes:work-order-progress:timeline-split',
    TIMELINE_SPLIT_RATIO,
  );
  const layout = useSplitOrientation('omf-mes:work-order-progress:split-orientation', 'column');

  const today = now ?? new Date();
  const offsetMinutes = -today.getTimezoneOffset();

  const filters = readFilters(searchParams, today);
  const { from: periodFrom, to: periodTo } = filters;
  const sort = readSort(searchParams, filters);
  const page = readPage(searchParams);
  const pageSize = readPageSizeParam(searchParams, PAGE_SIZE);
  const selectedWorkOrderId = readSelectedWorkOrderId(searchParams);
  const view = readView(searchParams);
  const detailTab = readDetailTab(searchParams);

  const isPeriodInAddress =
    searchParams.get('from') === filters.from && searchParams.get('to') === filters.to;
  useEffect(() => {
    if (isPeriodInAddress) return;

    setSearchParams((current) => withPeriod(current, { from: periodFrom, to: periodTo }), {
      replace: true,
    });
  }, [isPeriodInAddress, periodFrom, periodTo, setSearchParams]);

  const statuses = useWorkOrderStatusOptions();
  const statusCodes = statuses.isPending
    ? null
    : statuses.isUnavailable
      ? []
      : statuses.options.map((option) => option.value);
  const plant = useMasterDataPlant();
  const inPlantScope = <T extends object>(query: T | null): (T & { plantId?: number }) | null =>
    query === null || plant.isChecking ? null : { ...query, ...plantIdQuery(plant.plantId) };
  useOnMasterDataPlantChange(plant, () => {
    setSearchParams(
      (current) =>
        withSelectedWorkOrder(
          toAppliedSearchParams(current, { ...filters, productionLineId: '', processId: '' }, 1),
          null,
        ),
      { replace: true },
    );
  });
  const list = useWorkOrderProgressList(
    inPlantScope(
      toProgressListQuery(
        filters,
        view === 'timeline' ? TIMELINE_SORT : sort,
        page,
        offsetMinutes,
        pageSize,
        statusCodes,
      ),
    ),
  );
  const statusCounts = useWorkOrderStatusCounts(
    inPlantScope(toStatusCountQuery(filters, offsetMinutes, statusCodes)),
  );
  const crew = useWorkOrderCrew(selectedWorkOrderId);
  const split = view === 'timeline' ? timelineSplit : tableSplit;
  const isStacked = layout.orientation === 'column';

  const { detailCollapsed: timelineDetailCollapsed, toggleDetailCollapsed: toggleTimelineDetail } =
    timelineSplit;
  useEffect(() => {
    if (view === 'timeline' && !timelineDetailCollapsed) toggleTimelineDetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view]);

  const { detailCollapsed, toggleDetailCollapsed } = split;
  useEffect(() => {
    if (selectedWorkOrderId !== null && detailCollapsed) toggleDetailCollapsed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedWorkOrderId]);

  const lines = useProductionLineLookup();
  const shifts = useShiftLookup();
  const processes = useProcessLookup();

  const basisAt = list.dataUpdatedAt > 0 ? new Date(list.dataUpdatedAt) : today;
  const workOrders = list.data?.items ?? [];
  const detail = useWorkOrderDetail(
    selectedWorkOrderId,
    workOrders.find((workOrder) => workOrder.workOrderId === selectedWorkOrderId),
  );
  const rows = workOrders.map((workOrder) => toWorkOrderRow(workOrder, basisAt));
  const timelineDays = periodDays(filters);
  const restDays = useTimelineRestDays(
    view === 'timeline' ? rows : [],
    timelineDays,
    useProductionLinePlants(),
  );

  const items = useItemNames([
    ...workOrders.map((workOrder) => workOrder.itemId),
    ...(detail.data === undefined ? [] : [detail.data.itemId]),
  ]);
  const pageView = toPageView(list.data?.page ?? { page, size: pageSize, total: 0 }, rows.length);

  const initialFilters: ProgressFilters = { ...defaultPeriod(today), ...EMPTY_CONDITIONS };

  const apply = (next: ProgressFilters): void => {
    const statusCode =
      !next.includeCancelled && next.statusCode === CANCELLED_STATUS ? '' : next.statusCode;
    setSearchParams(toAppliedSearchParams(searchParams, { ...next, statusCode }, 1));
  };

  const countSummary = filters.statusCode === '' ? list.data?.summary : statusCounts.data;

  const itemLabel = (itemIdText: string): string => items.labelOf(itemIdText);
  const itemSpec = (itemIdText: string): string | null => items.specOf(itemIdText);
  const statusLabel = (statusCode: string): string => statuses.labelOf(statusCode);
  const lineLabel = (lineIdText: string): string => lines.labelOf(lineIdText);
  const select = (workOrderId: number): void => {
    setSearchParams(
      withSelectedWorkOrder(searchParams, workOrderId === selectedWorkOrderId ? null : workOrderId),
    );
  };
  const { splitRef, aboveRef: filterPaneRef } = useFitToViewport(
    `${view}-${String(pageView.isBeyondLast)}`,
  );
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: messages.common.inspectionHub.listCollapse,
    expandLabel: messages.common.inspectionHub.listExpand,
    count: list.data?.page.total,
    detail: split.detail,
    layout: layout.control,
  };
  const listHead = <PaneListHead title={t.list.heading} collapse={listCollapse} />;
  const isCompactList = !isStacked && !split.detailCollapsed && !split.collapsed;
  const isListLoading =
    (list.isPending && list.fetchStatus !== 'idle') || statusCodes === null || plant.isChecking;

  const pageNavRow =
    list.data === undefined ? null : (
      <PageNav
        view={pageView}
        onChange={(next) => {
          setSearchParams(withPage(searchParams, next));
        }}
        sizes={PAGE_SIZES}
        onChangeSize={(size) => {
          setSearchParams(toPageSizeSearchParams(searchParams, size, PAGE_SIZE));
        }}
      />
    );

  return (
    <div className="work-order-progress-workspace">
      <div className="work-order-progress-head">
        <Breadcrumb
          className="page-crumb"
          aria-label={messages.common.shell.breadcrumb}
          items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
        />
      </div>

      <section
        ref={filterPaneRef}
        className="pane work-order-progress-pane"
        aria-label={t.filters.legend}
      >
        <ProgressFilterBar
          appliedFilters={filters}
          initialFilters={initialFilters}
          lineLookup={lines}
          processLookup={processes}
          shiftLookup={shifts}
          onReset={() => {
            apply(initialFilters);
          }}
          onSearch={apply}
          refresh={
            <BasisBar
              onRefresh={() => {
                void queryClient.invalidateQueries({ queryKey: workOrderProgressKeys.all });
                void queryClient.invalidateQueries({
                  queryKey: workOrderCloseKeys.finalClosePreviewAll,
                });
              }}
            />
          }
        />
      </section>

      {pageView.isBeyondLast && (
        <div className="banner-slot">
          <AlertBanner variant="info">
            <p>{t.page.beyondLast}</p>
            <Button
              size="sm"
              variant="text"
              onClick={() => {
                setSearchParams(withPage(searchParams, 1));
              }}
            >
              {t.page.toFirst}
            </Button>
          </AlertBanner>
        </div>
      )}

      <div className="work-order-progress-list-head">
        <StatusFilter
          counts={countSummary?.statusCounts}
          labelOf={statusLabel}
          order={statuses.options.map((option) => option.value)}
          selected={filters.statusCode}
          total={countSummary?.totalCount}
          onSelect={(statusCode) => {
            apply({ ...filters, statusCode });
          }}
        />
        <SummaryBar summary={list.data?.summary} />
        <div className="work-order-progress-list-tools">
          <ViewToggle
            view={view}
            onChange={(next) => {
              setSearchParams(withView(searchParams, next));
            }}
          />
        </div>
      </div>

      <div
        ref={splitRef}
        className={`po-board-split work-order-progress-split${isStacked ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        {view === 'timeline' ? (
          <WorkOrderTimeline
            axis={toTimelineAxis(timelineDays)}
            restDays={restDays}
            basisAt={basisAt}
            isError={list.isError}
            isLoading={isListLoading}
            itemLabel={itemLabel}
            lineLabel={lineLabel}
            rows={rows}
            selectedWorkOrderId={selectedWorkOrderId}
            statusLabel={statusLabel}
            rowOffset={(page - 1) * pageSize}
            shiftLabel={(shiftIdText) => shifts.labelOf(shiftIdText)}
            onSelect={select}
            head={listHead}
            footer={pageNavRow}
          />
        ) : (
          <WorkOrderTable
            isError={list.isError}
            isLoading={isListLoading}
            itemLabel={itemLabel}
            itemSpec={itemSpec}
            lineLabel={lineLabel}
            period={filters}
            rows={rows}
            sort={sort}
            statusLabel={statusLabel}
            selectedWorkOrderId={selectedWorkOrderId}
            shiftLabel={(shiftIdText) => shifts.labelOf(shiftIdText)}
            onSelect={select}
            onSort={(key) => {
              setSearchParams(withSort(searchParams, nextSort(sort, key)));
            }}
            head={listHead}
            compact={isCompactList}
            footer={pageNavRow}
          />
        )}

        <PaneSplitter
          label={messages.common.inspectionHub.splitter}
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

        <section
          className="pane po-board-pane work-order-progress-detail"
          aria-label={messages.workOrderProgress.detail.title}
        >
          <DetailPane
            isError={detail.isError}
            isLoading={selectedWorkOrderId !== null && detail.isPending}
            isSelected={selectedWorkOrderId !== null}
            itemLabel={itemLabel}
            lineLabel={lineLabel}
            shiftLabel={(shiftIdText) => shifts.labelOf(shiftIdText)}
            statusLabel={statusLabel}
            workOrder={detail.data ?? null}
            crew={{
              data: crew.data,
              isLoading: selectedWorkOrderId !== null && crew.isPending,
              isError: crew.isError,
            }}
            tab={detailTab}
            onTabChange={(next) => setSearchParams(withDetailTab(searchParams, next))}
          />
        </section>
      </div>
    </div>
  );
};
