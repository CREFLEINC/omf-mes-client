import {
  Breadcrumb,
  Button,
  Checkbox,
  EmptyState,
  Icon,
  PageHeader,
  useToast,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

import { useScopedPlants } from '../../patterns/oa-access';
import { OaOnlyGate } from '../../patterns/oa-only-gate';
import { PageNav } from '../../patterns/page-nav';
import { usePageHub } from '../../patterns/page-hub';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { toApiError } from '../../patterns/request';
import { sessionKeys } from '../../patterns/session';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { LotScan } from '../inspection-documents/lot-scan';
import { withDraft, withJudgmentFilter } from '../oqc-inspection/filters';
import { JudgmentFilter } from '../oqc-inspection/judgment-filter';
import { InspectionDetail } from '../parts-iqc-inspection/inspection-detail';
import { useScanOpen } from '../parts-iqc-inspection/scan-open';
import { plantTodayRange } from '../parts-iqc-inspection/today';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import {
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  readFilters,
  readPage,
  readPageSize,
  readSelectedId,
  toListQuery,
  toPageParams,
  toPageSizeParams,
  toSearchParams,
  URL_KEYS,
  type QueueFilters,
} from './filters';
import { QueueLoadErrorBanner } from './load-error-banner';
import { toPageView } from './pagination';
import { useInspectionQueue } from './queries';
import { QueueDetailFilters } from './queue-detail-filters';
import { QueueTable } from './queue-table';
import { useItemNames, useLotNumbers, useLotSuppliers } from './reference-lookup';

const t = messages.iqcInspection;
const parts = messages.partsIqcInspection;
const hubText = messages.common.inspectionHub;

const TODAY_KEY = 'td';

const IqcInspectionScreenBody = () => {
  const hub = usePageHub();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const scopedPlants = useScopedPlants();
  const oaPlantIds =
    scopedPlants.status === 'ready' ? scopedPlants.oa.map((plant) => plant.plantId) : [];

  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: sessionKeys.current });
  }, [queryClient]);

  const filters = readFilters(searchParams);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selectedId = readSelectedId(searchParams);
  const todayOnly = searchParams.get(TODAY_KEY) === '1';

  const queue = useInspectionQueue({
    ...toListQuery(filters, page, pageSize),
    ...(todayOnly ? plantTodayRange() : {}),
  });
  const rows = queue.data?.rows ?? [];
  const pageView = toPageView(queue.data?.page ?? { page, size: 0, total: 0 }, rows.length);
  const itemNames = useItemNames(rows.map((row) => row.itemId));
  const lotNumbers = useLotNumbers(rows.map((row) => row.lotId));
  const lotSuppliers = useLotSuppliers(rows.map((row) => row.lotId));

  const keep = (params: URLSearchParams): URLSearchParams => {
    if (selectedId !== null) params.set(URL_KEYS.selected, String(selectedId));
    if (pageSize !== PAGE_SIZE) params.set(URL_KEYS.size, String(pageSize));
    if (todayOnly) params.set(TODAY_KEY, '1');
    return params;
  };

  const toggleToday = (on: boolean): void => {
    const params = keep(toSearchParams(filters));
    if (on) params.set(TODAY_KEY, '1');
    else params.delete(TODAY_KEY);
    setSearchParams(params);
  };

  const applyFilters = (next: QueueFilters): void => {
    if (
      page === 1 &&
      next.itemId === filters.itemId &&
      next.supplierId === filters.supplierId &&
      next.keyword === filters.keyword &&
      next.pendingOnly === filters.pendingOnly &&
      next.statusCode === filters.statusCode &&
      next.overallJudgmentCode === filters.overallJudgmentCode
    ) {
      void queue.refetch();
    }
    setSearchParams(keep(toSearchParams(next)));
  };

  const goToPage = (next: number): void => setSearchParams(toPageParams(searchParams, next));

  const openRequest = (inspectionRequestId: number | null): void => {
    const next = new URLSearchParams(searchParams);
    if (inspectionRequestId === null) next.delete(URL_KEYS.selected);
    else next.set(URL_KEYS.selected, String(inspectionRequestId));
    setSearchParams(next);
  };

  const [dirty, setDirty] = useState(false);
  const [scanFocus, setScanFocus] = useState(0);
  const focusScan = useCallback(() => setScanFocus((n) => n + 1), []);
  const [leaveTo, setLeaveTo] = useState<{ to: number | null } | null>(null);
  const onDirtyChange = useCallback((next: boolean) => setDirty(next), []);
  const moveTo = (to: number | null): void => {
    if (to === selectedId) return;
    if (selectedId !== null && dirty) setLeaveTo({ to });
    else openRequest(to);
  };
  const select = (inspectionRequestId: number): void => {
    moveTo(inspectionRequestId === selectedId ? null : inspectionRequestId);
  };

  const { scanOpen, setScanOpen, stay } = useScanOpen(selectedId);
  const openByScan = (inspectionRequestId: number, scannedLotId: number | null): void => {
    if (inspectionRequestId !== selectedId) select(inspectionRequestId);
    setScanOpen({ requestId: inspectionRequestId, lotId: scannedLotId, key: Date.now() });
  };

  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:iqc-inspection:split', 0.45);
  const layout = useSplitOrientation('omf-mes:inspection-hub:split-orientation');
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
  };

  const emptyContent = queue.isError ? (
    <p className="field-note">{t.queue.unavailable}</p>
  ) : queue.isPending ? (
    <p className="field-note">{t.queue.loading}</p>
  ) : pageView.isBeyondLast ? (
    <p className="field-note">
      {t.pageNav.beyondLast}{' '}
      <Button variant="outlined" size="sm" onClick={() => goToPage(1)}>
        {t.pageNav.toFirstPage}
      </Button>
    </p>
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

  return (
    <>
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}

      <section
        ref={aboveRef}
        className="pane iqc-inspection-panes iqc-inspection-search parts-iqc-search filter-field-surface"
      >
        <div className="parts-iqc-scan-row">
          <LotScan
            inspectionTypeCode="IQC"
            onFound={openByScan}
            focusSignal={scanFocus}
            inboundLotPlantIds={oaPlantIds}
          />
          <JudgmentFilter
            value={filters.overallJudgmentCode}
            onChange={(code) => applyFilters(withJudgmentFilter(filters, code))}
          />
          <div className="field-cell field-cell-unlabeled iqc-inspection-pending-only">
            <Checkbox checked={todayOnly} onChange={(event) => toggleToday(event.target.checked)}>
              {parts.today}
            </Checkbox>
          </div>
          <div className="field-cell field-cell-unlabeled iqc-inspection-pending-only">
            <Checkbox
              checked={filters.pendingOnly}
              onChange={(event) =>
                applyFilters(withDraft(filters, { ...filters, pendingOnly: event.target.checked }))
              }
            >
              {hubText.pendingOnly}
            </Checkbox>
          </div>
        </div>
        <QueueDetailFilters filters={filters} onApply={applyFilters} />
      </section>

      <div
        ref={splitRef}
        className={`po-board-split inspection-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section
          className="pane iqc-inspection-panes iqc-inspection-queue-pane"
          aria-label={t.queue.heading}
        >
          <PaneListHead
            title={t.queue.heading}
            collapse={{ ...listCollapse, count: queue.data?.page.total }}
          />
          {queue.isError && (
            <QueueLoadErrorBanner
              error={toApiError(queue.error)}
              onRetry={() => void queue.refetch()}
            />
          )}
          <QueueTable
            scrollX
            rows={rows}
            itemNames={itemNames}
            lotNumbers={lotNumbers}
            suppliers={lotSuppliers}
            selectedId={selectedId}
            onSelect={select}
            empty={emptyContent}
          />
          {queue.data !== undefined && (
            <PageNav
              meta={queue.data.page}
              sizes={LIST_PAGE_SIZES}
              buttonSize="md"
              onChangePage={goToPage}
              onChangeSize={(next) => setSearchParams(toPageSizeParams(searchParams, next))}
            />
          )}
        </section>

        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={{ ...listCollapse, count: queue.data?.page.total }}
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

        <section
          className="pane iqc-inspection-panes iqc-inspection-detail parts-iqc-detail"
          aria-label={t.detail.heading}
        >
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
            <InspectionDetail
              oa
              inspectionRequestId={selectedId}
              onDirtyChange={onDirtyChange}
              scanOpen={
                scanOpen !== null && scanOpen.requestId === selectedId
                  ? { lotId: scanOpen.lotId, key: scanOpen.key }
                  : null
              }
              onResultClosed={focusScan}
              onSubmitted={() => {
                setDirty(false);
                openRequest(null);
                setScanFocus((n) => n + 1);
                toast.show({ variant: 'success', description: parts.footer.submitted });
              }}
            />
          )}
        </section>
      </div>

      <LeaveGuard when={dirty} />
      {leaveTo !== null && (
        <DiscardDialog
          onStay={() => {
            setLeaveTo(null);
            stay();
          }}
          onLeave={() => {
            setDirty(false);
            openRequest(leaveTo.to);
            setLeaveTo(null);
          }}
        />
      )}
    </>
  );
};

export const IqcInspectionScreen = () => (
  <OaOnlyGate title={t.title} breadcrumbRoot={t.breadcrumbRoot}>
    <IqcInspectionScreenBody />
  </OaOnlyGate>
);
