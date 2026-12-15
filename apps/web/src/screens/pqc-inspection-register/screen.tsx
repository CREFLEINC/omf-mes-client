import { Breadcrumb, Button, Checkbox, EmptyState, Icon, PageHeader, Tabs } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useCallback, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { itemOptionLabel } from '../../patterns/item-select';
import { LeaveGuardProvider } from '../../patterns/leave-guard';
import { PageNav } from '../../patterns/page-nav';
import { toApiError } from '../../patterns/request';
import { usePageHub } from '../../patterns/page-hub';
import { type InspectionHubStatus } from '../../patterns/inspection-hub-counts';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import {
  FilterMoreButton,
  HiddenFilterChips,
  useFilterMore,
  type HiddenFilterChip,
} from '../../patterns/filter-more';
import { DiscardDialog } from '../routing/leave-guard';
import { LotScan } from '../inspection-documents/lot-scan';
import { plantTodayRange } from '../parts-iqc-inspection/today';
import { LIST_PAGE_SIZES, PAGE_SIZE, type ListPageSize } from '../oqc-inspection/filters';
import { JudgmentFilter } from '../oqc-inspection/judgment-filter';
import { QueueLoadErrorBanner } from '../oqc-inspection/load-error-banner';
import { useInspectionQueue } from '../oqc-inspection/queries';
import { useDirectSubmitter } from '../pqc-panel/direct-submitter';
import { PqcPanel } from '../pqc-panel/panel';
import { InspectionHistoryPanel, useInspectionHistory } from '../inspection-history/panel';
import { labelOfCode } from '../oqc-inspection/code-options';
import { CODE_GROUPS, toCodeOptions } from '../pqc-inspection/code-options';
import { useCodeValues, useInspectionRequestDetail } from '../pqc-inspection/queries';
import { useItem } from '../production-result/flow-queries';
import { ManualDetailSwitch, ManualInspectionAdd } from '../manual-inspection/entry';
import { EMPTY_PQC_FILTERS, PqcFilterBar, type PqcFilters } from './filter-bar';
import { PqcQueueTable } from './queue-table';

const t = messages.pqcInspectionRegister;
const tOqc = messages.oqcInspection;
const todayText = messages.partsIqcInspection;
const hubText = messages.common.inspectionHub;
const referenceText = messages.common.reference;

type HiddenChipKey = 'itemId' | 'workOrder' | 'keyword';

const chipOf = (
  key: HiddenChipKey,
  label: string,
  value: string,
): HiddenFilterChip<HiddenChipKey> => ({
  key,
  label: `${label}: ${value}`,
  removeLabel: messages.common.filterMore.remove(label),
});

const PQC = 'PQC';
const SELECTED_KEY = 'ir';

const toSelectedId = (raw: string | null): number | null => {
  const value = Number(raw);
  return raw !== null && Number.isInteger(value) && value > 0 ? value : null;
};

export const PqcInspectionRegisterScreen = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const hub = usePageHub();
  const selectedId = toSelectedId(searchParams.get(SELECTED_KEY));
  const [pendingOnly, setPendingOnly] = useState(true);
  const [todayOnly, setTodayOnly] = useState(false);
  const [statusCode, setStatusCode] = useState<InspectionHubStatus | null>(null);
  const [judgmentCode, setJudgmentCode] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<ListPageSize>(PAGE_SIZE);
  const [filters, setFilters] = useState<PqcFilters>(EMPTY_PQC_FILTERS);
  const fold = useFilterMore();
  const filterItem = useItem(filters.itemId);
  const filterItemLabel =
    filterItem.data !== undefined
      ? itemOptionLabel(filterItem.data)
      : filterItem.isError
        ? referenceText.failed
        : referenceText.loading;
  const hiddenChips: HiddenFilterChip<HiddenChipKey>[] = [
    ...(filters.itemId === null ? [] : [chipOf('itemId', t.columns.item, filterItemLabel)]),
    ...(filters.workOrderNo === ''
      ? []
      : [chipOf('workOrder', t.columns.workOrder, filters.workOrderNo)]),
    ...(filters.keyword === ''
      ? []
      : [chipOf('keyword', t.web.summary.inspectionRequestNo, filters.keyword)]),
  ];
  const removeChip = (key: HiddenChipKey): void => {
    setFilters((current) =>
      key === 'itemId'
        ? { ...current, itemId: null }
        : key === 'workOrder'
          ? { ...current, workOrderId: null, workOrderNo: '' }
          : { ...current, keyword: '' },
    );
    setPage(1);
  };
  const [dirty, setDirty] = useState(false);
  const [leaveTo, setLeaveTo] = useState<{ to: number | null; href?: string } | null>(null);
  const navigate = useNavigate();
  const leaveFor = (href: string): void => {
    if (selectedId !== null && dirty) {
      setLeaveTo({ to: selectedId, href });
      return;
    }
    void navigate(href);
  };
  const submitter = useDirectSubmitter();
  const judgmentOptions = toCodeOptions(useCodeValues(CODE_GROUPS.overallJudgment).data ?? []);
  const historyRevision = String(submitter.sentCount);
  const historyCount = useInspectionHistory(selectedId, historyRevision).data?.events.length;
  const selectedSkipped = useInspectionRequestDetail(selectedId).data?.statusCode === 'SKIPPED';
  const historyTab = {
    value: 'history',
    label: messages.inspectionHistory.heading,
    content: (
      <div className="oqc-inspection-tab-body">
        <div className="oqc-inspection-tab-head">
          <h3>{tOqc.detail.historyTitle}</h3>
          {historyCount !== undefined && (
            <span className="oqc-inspection-fold-chip">
              {tOqc.detail.historyCount(historyCount)}
            </span>
          )}
        </div>
        {selectedId !== null && (
          <InspectionHistoryPanel
            hideSourceLot
            inspectionRequestId={selectedId}
            judgmentLabelOf={(code) => labelOfCode(judgmentOptions, code)}
            revision={historyRevision}
          />
        )}
      </div>
    ),
  };

  const queue = useInspectionQueue({
    inspectionTypeCode: PQC,
    pendingOnly,
    ...(statusCode === null ? {} : { statusCode }),
    ...(judgmentCode === null ? {} : { overallJudgmentCode: judgmentCode }),
    ...(filters.itemId === null ? {} : { itemId: filters.itemId }),
    ...(filters.workOrderId === null ? {} : { workOrderId: filters.workOrderId }),
    ...(filters.keyword === '' ? {} : { q: filters.keyword }),
    ...(todayOnly ? plantTodayRange() : {}),
    page,
    size: pageSize,
  });
  const rows = queue.data?.rows ?? [];

  const openRequest = (inspectionRequestId: number | null): void => {
    setDirty(false);
    setLeaveTo(null);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (inspectionRequestId === null) next.delete(SELECTED_KEY);
      else next.set(SELECTED_KEY, String(inspectionRequestId));
      return next;
    });
  };
  const onDirtyChange = useCallback((next: boolean) => setDirty(next), []);

  const moveTo = (to: number | null): void => {
    if (to === selectedId) return;
    if (selectedId !== null && dirty) {
      setLeaveTo({ to });
      return;
    }
    openRequest(to);
  };
  const select = (inspectionRequestId: number): void =>
    moveTo(inspectionRequestId === selectedId ? null : inspectionRequestId);

  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:pqc-inspection-register:split');
  const layout = useSplitOrientation('omf-mes:inspection-hub:split-orientation');
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    count: queue.data?.page.total,
    detail: split.detail,
    layout: layout.control,
  };

  const emptyContent = queue.isError ? (
    <p className="field-note">{t.queue.unavailable}</p>
  ) : queue.isPending ? (
    <p className="field-note">{t.queue.loading}</p>
  ) : (
    <EmptyState
      size="sm"
      live
      icon={
        <span className="inspection-standard-empty-icon">
          <Icon name="assignment" size={20} />
        </span>
      }
      title={t.queue.empty}
      description={t.queue.emptyHint}
    />
  );

  const toggleToday = (next: boolean): void => {
    setTodayOnly(next);
    setPage(1);
  };

  const togglePendingOnly = (next: boolean): void => {
    setPendingOnly(next);
    if (next && statusCode === 'COMPLETED') setStatusCode(null);
    if (next) setJudgmentCode(null);
    setPage(1);
  };

  return (
    <>
      {hub === null && (
        <PageHeader
          title={selectedId === null ? t.title : t.detail.sectionTitle}
          breadcrumb={
            <Breadcrumb
              items={[
                { label: t.breadcrumbRoot },
                { label: t.title },
                ...(selectedId === null ? [] : [{ label: t.detail.sectionTitle }]),
              ]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}

      <section ref={aboveRef} className="pane pqc-web-search filter-field-surface">
        <LotScan
          inspectionTypeCode={PQC}
          matchBy="workOrder"
          noRequestMessage={t.filters.lotNoRequest}
          onFound={select}
        />
        <JudgmentFilter
          value={judgmentCode}
          onChange={(code) => {
            setJudgmentCode(code);
            if (code !== null) setPendingOnly(false);
            if (code !== null && (statusCode === 'REQUESTED' || statusCode === 'IN_PROGRESS'))
              setStatusCode(null);
            setPage(1);
          }}
        />
        <div className="field-cell field-cell-unlabeled inspection-pending-only">
          <Checkbox checked={todayOnly} onChange={(event) => toggleToday(event.target.checked)}>
            {todayText.today}
          </Checkbox>
        </div>
        <div className="field-cell field-cell-unlabeled inspection-pending-only">
          <Checkbox
            checked={pendingOnly}
            onChange={(event) => togglePendingOnly(event.target.checked)}
          >
            {messages.pqcInspectionRegister.queue.pendingOnly}
          </Checkbox>
        </div>
        <div className="inspection-filter-more">
          <FilterMoreButton open={fold.isOpen} controlsId={fold.id} onToggle={fold.toggle} />
        </div>
        <div id={fold.id} className="inspection-detail-filters" hidden={!fold.isOpen}>
          <PqcFilterBar
            applied={filters}
            showPendingOnly={false}
            statusCode={statusCode}
            pendingOnly={pendingOnly}
            onTogglePendingOnly={togglePendingOnly}
            onSearch={(next) => {
              setFilters(next);
              setPage(1);
            }}
            onReset={() => {
              setFilters(EMPTY_PQC_FILTERS);
              setPendingOnly(true);
              setStatusCode(null);
              setJudgmentCode(null);
              setPage(1);
            }}
          />
        </div>
        <HiddenFilterChips open={fold.isOpen} chips={hiddenChips} onRemove={removeChip} />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section className="pane pqc-web-list" aria-label={t.queue.heading}>
          <PaneListHead
            title={t.queue.heading}
            collapse={listCollapse}
            action={<ManualInspectionAdd inspectionTypeCode={PQC} onCreated={openRequest} />}
          />
          {queue.isError && (
            <QueueLoadErrorBanner
              error={toApiError(queue.error)}
              onRetry={() => void queue.refetch()}
            />
          )}

          <PqcQueueTable
            scrollX={layout.orientation === 'row'}
            rows={rows}
            onSelect={select}
            selectedId={selectedId}
            empty={emptyContent}
          />

          {queue.data !== undefined && (
            <PageNav
              meta={queue.data.page}
              buttonSize="md"
              onChangePage={setPage}
              sizes={LIST_PAGE_SIZES}
              onChangeSize={(size) => {
                setPageSize(size);
                setPage(1);
              }}
            />
          )}
        </section>

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}

        <section className="pane pqc-web-detail" aria-label={t.detail.paneLabel}>
          {selectedId === null ? (
            <EmptyState
              size="sm"
              icon={
                <span className="inspection-standard-empty-icon">
                  <Icon name="layers" size={20} />
                </span>
              }
              title={hubText.pickRequest}
              description={hubText.pickRequestHint}
            />
          ) : (
            <ManualDetailSwitch inspectionRequestId={selectedId} inspectionTypeCode={PQC}>
              <LeaveGuardProvider value={leaveFor}>
                <PqcPanel
                  key={selectedId}
                  inspectionRequestId={selectedId}
                  submitter={submitter}
                  workerNo={null}
                  requiresWorker={false}
                  withKeypad={false}
                  variant="web"
                  onDirtyChange={onDirtyChange}
                />
              </LeaveGuardProvider>
              {!selectedSkipped && (
                <div className="oqc-inspection-aux">
                  <section className="pane oqc-inspection-fold oqc-inspection-history-card">
                    <Tabs
                      key={selectedId}
                      aria-label={messages.inspectionHistory.heading}
                      items={[historyTab]}
                    />
                  </section>
                </div>
              )}
            </ManualDetailSwitch>
          )}
        </section>
      </div>

      {leaveTo !== null && (
        <DiscardDialog
          onStay={() => setLeaveTo(null)}
          onLeave={() =>
            leaveTo.href === undefined ? openRequest(leaveTo.to) : void navigate(leaveTo.href)
          }
        />
      )}
    </>
  );
};
