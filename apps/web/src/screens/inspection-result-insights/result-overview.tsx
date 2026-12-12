import {
  AlertBanner,
  Button,
  EmptyState,
  Icon,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { ReactNode } from 'react';

import type { LookupSource } from '../../patterns/lookup-display';
import { PaneListHead, type PaneCollapse } from '../../patterns/po-board';
import {
  DEFAULT_INSPECTION_RESULT_PAGE_SIZE,
  type InspectionInsightFilters,
  type InspectionResultSort,
} from './filters';
import { useLotIdByNo } from './history-queries';
import { useInspectionResults } from './queries';
import { RefreshStatus } from './refresh-status';
import { toInspectionResultTreeRows } from './reinspection-chain';
import { toInspectionListQuery } from './request-queries';
import { ResultTable } from './result-table';
import { CalibrationNotice } from './summary-panels';
import { PAGE_SIZES, PageNav, type PageSize } from '../../patterns/page-nav';

const t = messages.inspectionResultInsights.overview;

export interface ResultLabels {
  item: LookupSource;
  judgment: LookupSource;
}

interface ResultOverviewProps {
  filters: InspectionInsightFilters;
  queriesEnabled?: boolean;
  validationPending?: boolean;
  sort: InspectionResultSort;
  page: number;
  labels: ResultLabels;
  onSortChange: (sort: InspectionResultSort) => void;
  onPageChange: (page: number) => void;
  pageSize?: PageSize;
  onPageSizeChange?: (size: PageSize) => void;
  selectedId?: number | null;
  scrollX?: boolean;
  onSelectResult: (inspectionResultId: number) => void;
  onViewExpiredCalibration: () => void;
  collapse?: PaneCollapse;
}

const TABLE_SORTS: Record<InspectionResultSort, SortState> = {
  'inspectionRequestNo,asc': { key: 'inspectionRequestNo', direction: 'ascending' },
  'inspectionRequestNo,desc': { key: 'inspectionRequestNo', direction: 'descending' },
  'inspectedAt,asc': { key: 'inspectedAt', direction: 'ascending' },
  'inspectedAt,desc': { key: 'inspectedAt', direction: 'descending' },
  'rejectedQty,asc': { key: 'rejectedQty', direction: 'ascending' },
  'rejectedQty,desc': { key: 'rejectedQty', direction: 'descending' },
};

const toTableSort = (sort: InspectionResultSort): SortState => TABLE_SORTS[sort];

const toServerSort = (sort: SortState | null): InspectionResultSort => {
  if (sort === null || !['inspectionRequestNo', 'inspectedAt', 'rejectedQty'].includes(sort.key))
    return 'inspectedAt,desc';
  return `${sort.key},${sort.direction === 'ascending' ? 'asc' : 'desc'}` as InspectionResultSort;
};

export const ResultOverview = ({
  filters,
  queriesEnabled = true,
  validationPending = false,
  sort,
  page,
  labels,
  onSortChange,
  onPageChange,
  pageSize = DEFAULT_INSPECTION_RESULT_PAGE_SIZE,
  onPageSizeChange,
  selectedId = null,
  scrollX = false,
  onSelectResult,
  onViewExpiredCalibration,
  collapse,
}: ResultOverviewProps) => {
  const head = (extra?: ReactNode, count?: number) =>
    collapse === undefined ? (
      <h2 className="pane-title" id="inspection-results-title">
        {t.pane}
      </h2>
    ) : (
      <PaneListHead
        title={t.pane}
        titleId="inspection-results-title"
        collapse={count === undefined ? collapse : { ...collapse, count }}
        className="inspection-results-pane-head"
      >
        {extra}
      </PaneListHead>
    );
  const lotNo = filters.lotNo.trim();
  const hasLot = lotNo !== '';
  const lot = useLotIdByNo(queriesEnabled ? lotNo : '');
  const lotId = hasLot ? (lot.data ?? undefined) : undefined;
  const list = useInspectionResults(filters, sort, page, queriesEnabled, lotId, pageSize);
  const hasPeriod = filters.from !== '' && filters.to !== '';
  const isBlocked =
    !queriesEnabled ||
    toInspectionListQuery(filters, sort, page, hasLot ? (lotId ?? 0) : undefined) === null;

  if (!isBlocked && hasLot && (lot.isPending || lot.isError || lot.data === null)) {
    return (
      <section
        className="pane inspection-results-pane inspection-results-empty-pane"
        aria-labelledby="inspection-results-title"
      >
        {head()}
        {lot.isPending && (
          <div role="status" aria-label={t.lotChecking}>
            <SkeletonText lines={1} />
          </div>
        )}
        {lot.isError && (
          <AlertBanner
            variant="error"
            title={t.lotFailed}
            action={
              <Button size="sm" variant="outlined" onClick={() => void lot.refetch()}>
                {t.retry}
              </Button>
            }
          />
        )}
        {lot.data === null && (
          <EmptyState
            size="sm"
            title={t.lotNotFound(lotNo)}
            description={t.lotNotFoundDescription}
          />
        )}
      </section>
    );
  }

  if (isBlocked) {
    return (
      <section
        className="pane inspection-results-pane inspection-results-empty-pane"
        aria-labelledby="inspection-results-title"
      >
        {head()}
        <EmptyState
          size="sm"
          title={
            queriesEnabled
              ? t.blockedPeriod
              : validationPending
                ? t.blockedPending
                : t.blockedInvalid
          }
          icon={queriesEnabled ? <Icon name="search" size={32} /> : undefined}
          description={
            queriesEnabled
              ? undefined
              : validationPending
                ? t.blockedPendingDescription
                : t.blockedInvalidDescription
          }
        />
      </section>
    );
  }

  return (
    <section className="pane inspection-results-pane" aria-labelledby="inspection-results-title">
      {collapse === undefined ? (
        <div className="inspection-results-pane-head">
          {head()}
          <RefreshStatus />
        </div>
      ) : (
        head(<RefreshStatus />, list.isPlaceholderData ? undefined : list.data?.page.total)
      )}
      {hasPeriod && filters.calibrationExpired === '' && filters.lotNo.trim() === '' && (
        <CalibrationNotice
          filters={filters}
          queriesEnabled={queriesEnabled}
          onViewExpiredCalibration={onViewExpiredCalibration}
        />
      )}
      {(list.isPending || list.isPlaceholderData) && (
        <div role="status" aria-label={t.loading}>
          <SkeletonText lines={3} />
        </div>
      )}
      {list.isError && (
        <AlertBanner
          variant="error"
          title={t.failed}
          action={
            <Button size="sm" variant="outlined" onClick={() => void list.refetch()}>
              {t.retry}
            </Button>
          }
        />
      )}
      {!list.isError && !list.isPlaceholderData && list.data !== undefined && (
        <>
          <ResultTable
            rows={toInspectionResultTreeRows(list.data.items)}
            labels={labels}
            sort={toTableSort(sort)}
            onSortChange={(next) => onSortChange(toServerSort(next))}
            selectedId={selectedId}
            onSelect={onSelectResult}
            scrollX={scrollX}
            isBusy={list.isFetching}
          />
          <PageNav
            meta={{
              page: list.data.page.page,
              size: PAGE_SIZES.find((size) => size === list.data.page.size) ?? pageSize,
              total: list.data.page.total,
            }}
            onChangePage={onPageChange}
            onChangeSize={onPageSizeChange}
            controlSize="sm"
            buttonSize="md"
          />
        </>
      )}
    </section>
  );
};
