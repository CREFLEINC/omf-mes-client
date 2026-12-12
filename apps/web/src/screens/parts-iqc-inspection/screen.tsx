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
import { useCallback, useState } from 'react';
import { useSearchParams } from 'react-router';

import type { ScopedPlant } from '../../patterns/oa-access';
import { PageNav } from '../../patterns/page-nav';
import { usePageHub } from '../../patterns/page-hub';
import {
  PaneListHead,
  PaneSplitter,
  useFitToViewport,
  usePaneSplit,
} from '../../patterns/po-board';
import { toApiError } from '../../patterns/request';
import { Select } from '../../patterns/select';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { LotScan } from '../inspection-documents/lot-scan';
import {
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  URL_KEYS,
  readFilters,
  readPage,
  readPageSize,
  readSelectedId,
  toListQuery,
  toPageParams,
  toPageSizeParams,
  toSearchParams,
  type QueueFilters,
} from '../iqc-inspection/filters';
import { QueueLoadErrorBanner } from '../iqc-inspection/load-error-banner';
import { toPageView } from '../iqc-inspection/pagination';
import { QueueDetailFilters } from '../iqc-inspection/queue-detail-filters';
import { QueueTable } from '../iqc-inspection/queue-table';
import { useItemNames, useLotNumbers, useLotSuppliers } from '../iqc-inspection/reference-lookup';
import { withDraft, withJudgmentFilter } from '../oqc-inspection/filters';
import { JudgmentFilter } from '../oqc-inspection/judgment-filter';
import { DiscardDialog, LeaveGuard } from '../routing/leave-guard';
import { InspectionDetail } from './inspection-detail';
import { usePartsQueue } from './queries';
import { useScanOpen } from './scan-open';
import { plantTodayRange } from './today';

const t = messages.partsIqcInspection;
const oa = messages.iqcInspection;
const hubText = messages.common.inspectionHub;
const PLANT_KEY = 'pl';
const TODAY_KEY = 'td';

export interface PartsIqcInspectionScreenProps {
  plants: ScopedPlant[];
}

export const PartsIqcInspectionScreen = ({ plants }: PartsIqcInspectionScreenProps) => {
  const hub = usePageHub();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const filters = readFilters(searchParams);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selectedId = readSelectedId(searchParams);
  const plantParam = Number(searchParams.get(PLANT_KEY));
  const todayOnly = searchParams.get(TODAY_KEY) === '1';
  const plantId =
    plants.find((plant) => plant.plantId === plantParam)?.plantId ?? plants[0]?.plantId ?? 0;

  const queue = usePartsQueue({
    ...toListQuery(filters, page, pageSize),
    plantId,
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
    if (plants.length > 1) params.set(PLANT_KEY, String(plantId));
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

  const changePlant = (next: number): void => {
    const params = toSearchParams(filters);
    params.set(PLANT_KEY, String(next));
    if (todayOnly) params.set(TODAY_KEY, '1');
    if (pageSize !== PAGE_SIZE) params.set(URL_KEYS.size, String(pageSize));
    setSearchParams(params);
  };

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
  const split = usePaneSplit('omf-mes:parts-iqc-inspection:split', 0.45);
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
    <p className="field-note">{oa.queue.unavailable}</p>
  ) : queue.isPending ? (
    <p className="field-note">{oa.queue.loading}</p>
  ) : pageView.isBeyondLast ? (
    <p className="field-note">
      {oa.pageNav.beyondLast}{' '}
      <Button variant="outlined" size="sm" onClick={() => goToPage(1)}>
        {oa.pageNav.toFirstPage}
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
      title={oa.queue.empty}
      description={oa.queue.emptyHint}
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
        {plants.length > 1 && (
          <div className="field-cell parts-iqc-plant">
            <span className="field-label" id="parts-iqc-plant">
              {t.plant}
            </span>
            <Select
              aria-labelledby="parts-iqc-plant"
              value={String(plantId)}
              options={plants.map((plant) => ({
                value: String(plant.plantId),
                label: `${plant.plantCode} · ${plant.plantName}`,
              }))}
              onChange={(value) => changePlant(Number(value))}
            />
          </div>
        )}
        <div className="parts-iqc-scan-row">
          <LotScan
            inspectionTypeCode="IQC"
            onFound={openByScan}
            focusSignal={scanFocus}
            inboundLotPlantIds={plantId > 0 ? [plantId] : []}
          />
          <JudgmentFilter
            value={filters.overallJudgmentCode}
            onChange={(code) => applyFilters(withJudgmentFilter(filters, code))}
          />
          <div className="field-cell field-cell-unlabeled iqc-inspection-pending-only">
            <Checkbox checked={todayOnly} onChange={(event) => toggleToday(event.target.checked)}>
              {t.today}
            </Checkbox>
          </div>
          <div className="field-cell field-cell-unlabeled iqc-inspection-pending-only">
            <Checkbox
              checked={filters.pendingOnly}
              onChange={(event) =>
                applyFilters(withDraft(filters, { ...filters, pendingOnly: event.target.checked }))
              }
            >
              {messages.common.inspectionHub.pendingOnly}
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
          aria-label={oa.queue.heading}
        >
          <PaneListHead
            title={oa.queue.heading}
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
          aria-label={t.dialog.title}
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
                toast.show({ variant: 'success', description: t.footer.submitted });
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
