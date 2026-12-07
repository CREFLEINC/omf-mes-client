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
  /** 한 쪽 결과 수(20 · 50 · 100) — 바꾸면 첫 쪽으로 간다. */
  pageSize?: PageSize;
  onPageSizeChange?: (size: PageSize) => void;
  /** 지금 상세에 연 검사 결과. */
  selectedId?: number | null;
  /** 좌우 배치 — 목록 열을 줄이지 않고 표 안에서 가로로 구른다. */
  scrollX?: boolean;
  onSelectResult: (inspectionResultId: number) => void;
  onViewExpiredCalibration: () => void;
  /**
   * 있으면 제목 줄 오른쪽 끝에 [좌우 | 상하] [목록 접기 | 상세 접기]가 선다(사용자 지시 2026-12-04 — 다른 목록 · 상세 화면과 같다).
   * 없으면(단독으로 그릴 때) 제목만.
   */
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
  /* LOT 번호 → id(omf-all-around#85). 못 풀면 목록을 세우지 않고 그 사유를 말한다. */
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
          /* 기간 · LOT 이 비었을 때는 아이콘 + 한 줄(사용자 시안 · omf-all-around#217). */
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
      {/*
       * 머리 — 「검사 결과」 · 건수, 오른쪽 끝 갱신 아이콘 · [좌우 | 상하] · [목록 | 상세](사용자 2026-12-07 개편 안 A).
       * KPI 다섯 칸 · 유형별 요약 탭은 뺐다 — 유형은 조회 줄 「검사 유형」으로 거르고, 집계는 「불량 분석」 보기에 있다.
       */}
      {collapse === undefined ? (
        <div className="inspection-results-pane-head">
          {head()}
          <RefreshStatus />
        </div>
      ) : (
        /* 새 조회를 받는 동안(앞 자료를 잠시 보이는 중)은 앞 건수를 보이지 않는다. */
        head(<RefreshStatus />, list.isPlaceholderData ? undefined : list.data?.page.total)
      )}
      {/* 검교정 만료 장비 측정이 섞였을 때만 알림 한 줄 — [만료만 보기]로 바로 거른다. */}
      {/*
       * LOT 조회는 기간 없이 그 LOT 의 전 이력을 보인다 — 기간으로 센 만료 건수와 모집단이 달라 알림을 두지 않는다.
       */}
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
          {/* 표 아래 쪽 이동 줄 — 총 건수 · 쪽 크기 · 처음/이전/n·N/다음/마지막(공용 부품 · 사용자 2026-10-30). */}
          <PageNav
            meta={{
              page: list.data.page.page,
              size: PAGE_SIZES.find((size) => size === list.data.page.size) ?? pageSize,
              total: list.data.page.total,
            }}
            onChangePage={onPageChange}
            onChangeSize={onPageSizeChange}
            /* 건수 선택칸은 작게, 처음 · 이전 … 단추는 종전 크기(사용자 2026-11-02). */
            controlSize="sm"
            buttonSize="md"
          />
        </>
      )}
    </section>
  );
};
