import {
  Button,
  Chip,
  type Column,
  EmptyState,
  SkeletonText,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useState, type ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { SelectableTable } from '../../patterns/selectable-table';
import { codeNameOf, useStocktakingCodeLists } from '../stocktaking/code-options';
import { CountInfoSection, statusToneOf } from './count-info-section';
import { useInventoryCountDetail } from '../stocktaking/queries';
import type { CountView } from '../stocktaking/types';
import {
  useCountStatusNames,
  useWarehouseCounts,
  DEFAULT_COUNT_SORT,
  type CountSortKey,
} from './count-queries';
import { DetailBlock, InfoTable } from './detail-block';
import { LoadErrorBanner } from './load-error-banner';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';

const t = messages.stocktaking;
const ts = t.inStatus;

/** ① 실사 목록 조건 — 재고실사 탭과 같이 계획일 시작 · 종료 · 진행만(창고는 위 조회 조건). */
interface CountListFilters {
  from: string;
  to: string;
  inProgressOnly: boolean;
}

const EMPTY_LIST_FILTERS: CountListFilters = { from: '', to: '', inProgressOnly: false };

/** 조건 상자의 값(기간)만 — 「진행」은 목록 제목 줄의 칩이라 [초기화] 대상이 아니다. */
const EMPTY_DATE_FILTERS = { from: '', to: '' };
const toDateFilters = ({ from, to }: CountListFilters) => ({ from, to });

/** 계획일 머리글을 누른 다음 정렬 — 서버가 늘 정렬하므로 「정렬 없음」이 없다(내림 ↔ 오름만 오간다). */
const nextCountSort = (next: SortState | null): CountSortKey =>
  next !== null && next.key === 'plannedDate' && next.direction === 'descending'
    ? 'plannedDate,desc'
    : 'plannedDate,asc';

export interface CountPaneProps {
  warehouseId: number;
  warehouseLabel: string;
}

/**
 * 「실사 이력」 창의 본문(omf-all-around#393) — ① 실사 목록 · ② 고른 실사의 실사 정보 · 실사 상세.
 * 조회만 한다 — 실사 단위 [재고 조정] · [마감]과 입력은 정보 탭에 있다(사용자 지시 2026-12-03). 고른 실사는 주소에 싣지 않는다.
 */
export const CountPane = ({ warehouseId, warehouseLabel }: CountPaneProps) => {
  const statusNames = useCountStatusNames();
  const codeLists = useStocktakingCodeLists();

  /* ① 실사 목록 — 조건은 이 탭 안에서만 쓴다(주소에 싣지 않는다). */
  const [draftFilters, setDraftFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listFilters, setListFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listPage, setListPage] = useState(1);
  const [listSize, setListSize] = useState<ListPageSize>(10);
  const [listSort, setListSort] = useState<CountSortKey>(DEFAULT_COUNT_SORT);
  const list = useWarehouseCounts({
    warehouseId,
    ...(listFilters.from === '' ? {} : { plannedDateFrom: listFilters.from }),
    ...(listFilters.to === '' ? {} : { plannedDateTo: listFilters.to }),
    ...(listFilters.inProgressOnly ? { inProgressOnly: true as const } : {}),
    sort: listSort,
    page: listPage,
    size: listSize,
  });
  const listRows = list.data?.items ?? [];
  const listPageView = toPageView(
    list.data?.page ?? { page: listPage, size: listSize, total: 0 },
    listRows.length,
  );

  const statusBadge = (statusCode: string): ReactNode => (
    <Chip variant="status" size="sm" status={statusToneOf(statusCode)}>
      {statusNames.get(statusCode) ?? statusCode}
    </Chip>
  );
  const blindBadge = (
    <Chip variant="status" size="sm" status="idle">
      {ts.blindBadge}
    </Chip>
  );

  const listColumns: Column<CountView>[] = [
    { key: 'inventoryCountNo', header: t.table.inventoryCountNo, width: '168px', align: 'center' },
    {
      key: 'countTypeCode',
      header: t.table.countType,
      width: '112px',
      align: 'center',
      render: (row) => codeNameOf(codeLists.names.countType, row.countTypeCode),
    },
    {
      key: 'plannedDate',
      header: t.table.plannedDate,
      width: '120px',
      align: 'center',
      sortable: true,
    },
    {
      key: 'blindCount',
      header: ts.blindColumn,
      width: '112px',
      align: 'center',
      render: (row) => (row.blindCount ? blindBadge : null),
    },
    {
      key: 'statusCode',
      header: t.table.status,
      width: '112px',
      align: 'center',
      render: (row) => statusBadge(row.statusCode),
    },
  ];
  const orderedList = useColumnOrder('omf-mes:stock-status:columns:counts:order', listColumns);
  const resizableList = useColumnWidths('omf-mes:stock-status:columns:counts', orderedList, {
    freeGrow: true,
  });
  const fitList = useFitColumns(resizableList.columns, { scrollX: true });

  /* ② 고른 실사 — 다시 누르면 푼다(왼쪽 목록과 같다). */
  const [countId, setCountId] = useState<number | null>(null);
  const detailQuery = useInventoryCountDetail(countId);
  const detail = detailQuery.data;
  const isClosed = detail?.summary.closeBlockedReasonCode === 'ALREADY_CLOSED';

  /* ---------- ① ---------- */
  /* 「진행」 칩의 건수 — 지금 조회 기간 안의 진행 중 실사 수(품질 상태 칩이 조건 안의 건수를 보이는 것과 같다). */
  const inProgressTotal = useWarehouseCounts({
    warehouseId,
    ...(listFilters.from === '' ? {} : { plannedDateFrom: listFilters.from }),
    ...(listFilters.to === '' ? {} : { plannedDateTo: listFilters.to }),
    inProgressOnly: true,
    size: 1,
  }).data?.page.total;
  const listTitle = `${ts.listTitle}${list.data === undefined ? '' : ` ${messages.common.paneList.count(list.data.page.total)}`}`;

  const searchReasonId = useId();
  const searchReason =
    draftFilters.from === '' || draftFilters.to === '' ? ts.listSearchNeedsPeriod : null;

  /* 조건 상자 → 목록 제목(「진행」 칩) → 표 — 현황 관리 본 화면의 조건 줄 → 목록 제목 → 표와 같은 차례(사용자 지시 2026-12-03). */
  const listBlock = (
    <section className="stock-status-detail-block" aria-label={listTitle}>
      {/* 조회 조건 — 다른 조회 줄과 같은 상자 · 차례([조회] → [초기화], 초기화는 조건이 바뀌었을 때만 · 사용자 지시 2026-12-03). */}
      <section
        className="stock-status-count-filter filter-field-surface"
        aria-label={ts.listFilterLabel}
      >
        <div className="filter-bar">
          <DateRangeFields
            clearable
            startLabel={ts.plannedFromLabel}
            endLabel={ts.plannedToLabel}
            placeholder={messages.common.selectDate}
            /* 두 날짜 칸은 같은 폭 — 흐린 문구와 달력 아이콘이 다 들어가는 만큼만, 좁으면 단추가 다음 줄로 내려간다(사용자 지시 2026-12-03). */
            className="stock-status-count-date"
            from={draftFilters.from}
            to={draftFilters.to}
            onChange={(from, to) => {
              setDraftFilters((prev) => ({ ...prev, from, to }));
            }}
          />
          <div className="field-cell field-cell-unlabeled filter-actions-end">
            <div className="filter-actions">
              {/* 기간 두 칸을 다 골라야 [조회] — 열 때는 기간 없이 전체 목록 그대로(사용자 지시 · omf-all-around#405). */}
              <Button
                disabled={searchReason !== null}
                aria-describedby={searchReason === null ? undefined : searchReasonId}
                onClick={() => {
                  setListFilters(draftFilters);
                  setListPage(1);
                }}
              >
                {messages.common.search}
              </Button>
              {hasChangedFilters(EMPTY_DATE_FILTERS, toDateFilters(draftFilters), toDateFilters(listFilters)) && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    setDraftFilters((prev) => ({ ...prev, ...EMPTY_DATE_FILTERS }));
                    setListFilters((prev) => ({ ...prev, ...EMPTY_DATE_FILTERS }));
                    setListPage(1);
                  }}
                >
                  {messages.common.reset}
                </Button>
              )}
            </div>
            {searchReason !== null && (
              <span id={searchReasonId} className="field-note">
                {searchReason}
              </span>
            )}
          </div>
        </div>
      </section>

      <div className="stock-status-detail-head">
        {/* 건수는 다른 목록 제목(「재고 잔액 목록 8건」)과 같은 작은 글씨(사용자 지시 2026-12-03). */}
        <div className="stock-status-count-list-title">
          <h3 className="stock-status-detail-title">{ts.listTitle}</h3>
          {list.data !== undefined && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(list.data.page.total)}
            </span>
          )}
        </div>
        {/* 「진행」 칩 — 누르면 진행 중 실사만 바로 다시 조회한다(현황 관리 품질 상태 칩과 같은 모양 · 동작). */}
        <div className="inspection-hub-counts" role="group" aria-label={ts.listTitle}>
          <Chip
            variant="filter"
            size="sm"
            selected={listFilters.inProgressOnly}
            aria-pressed={listFilters.inProgressOnly}
            aria-label={
              listFilters.inProgressOnly
                ? messages.stockStatus.filters.qualityChipOff(ts.inProgressChip)
                : messages.stockStatus.filters.qualityChipOn(ts.inProgressChip)
            }
            onSelectedChange={(next) => {
              setDraftFilters((prev) => ({ ...prev, inProgressOnly: next }));
              setListFilters((prev) => ({ ...prev, inProgressOnly: next }));
              setListPage(1);
            }}
          >
            {inProgressTotal === undefined
              ? ts.inProgressChip
              : messages.stockStatus.filters.qualityChipCount(ts.inProgressChip, inProgressTotal)}
          </Chip>
        </div>
      </div>

      {list.isError ? (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : list.isPending ? (
        <div role="status" aria-label={t.loading.counts}>
          <SkeletonText lines={2} />
        </div>
      ) : (
        <>
          <div ref={fitList.ref} className="wide-table stock-status-count-table" style={resizableList.style}>
            <SelectableTable
              columns={fitList.columns}
              rows={listRows}
              getRowId={(row) => String(row.inventoryCountId)}
              activeId={countId === null ? null : String(countId)}
              rowLabel={(row) =>
                row.inventoryCountId === countId
                  ? messages.stockStatus.actions.deselectRow(row.inventoryCountNo)
                  : t.actions.selectRow(row.inventoryCountNo)
              }
              /* 계획일 정렬은 서버가 한다(전체 결과를 정렬해 쪽을 나눈다) — 바꾸면 첫 쪽부터. */
              sort={{
                key: 'plannedDate',
                direction: listSort === 'plannedDate,asc' ? 'ascending' : 'descending',
              }}
              onSortChange={(next) => {
                setListSort(nextCountSort(next));
                setListPage(1);
              }}
              onActivate={(row) => {
                /* 고른 실사를 다시 누르면 푼다 — 왼쪽 목록과 같다. */
                setCountId((current) =>
                  current === row.inventoryCountId ? null : row.inventoryCountId,
                );
              }}
              empty={
                <EmptyState
                  size="sm"
                  title={
                    listPageView.isBeyondLast ? t.empty.beyondLastTitle : ts.noCountsTitle
                  }
                  description={listPageView.isBeyondLast ? undefined : ts.noCountsDescription}
                />
              }
            />
          </div>
          <PageNav
            view={listPageView}
            onChange={setListPage}
            sizes={LIST_PAGE_SIZES}
            onChangeSize={(size) => {
              setListSize(size);
              setListPage(1);
            }}
          />
        </>
      )}
    </section>
  );

  /* 고른 실사의 「실사 정보」 — 조회만(단추 · 마감은 정보 탭 · 사용자 지시 2026-12-03). */
  const countHead = (): ReactNode =>
    detail === undefined ? null : (
      <CountInfoSection
        detail={detail}
        isActive={!isClosed}
        isClosed={isClosed}
        warehouseLabel={warehouseLabel}
        isStacked
      />
    );

  /* ---------- ② ---------- */
  const detailBlock = (): ReactNode => {
    if (countId === null) return null;

    if (detailQuery.isError) {
      return (
        <DetailBlock title={ts.detailTitle} hideTitle>
          <LoadErrorBanner
            error={detailQuery.error}
            onRetry={() => {
              void detailQuery.refetch();
            }}
          />
        </DetailBlock>
      );
    }

    if (detail === undefined) {
      return (
        <div role="status" aria-label={t.loading.detail}>
          <SkeletonText lines={2} />
        </div>
      );
    }

    const { summary } = detail;

    return (
      <DetailBlock title={ts.detailTitle} hideTitle>
        <InfoTable
          inline
          label={t.detail.summaryLabel}
          items={[
            {
              key: 'planned',
              label: t.detail.planned,
              value: t.detail.countValue(summary.plannedCount),
            },
            {
              key: 'counted',
              label: t.detail.counted,
              value: t.detail.countValue(summary.countedCount),
            },
            {
              key: 'uncounted',
              label: t.detail.uncounted,
              value: t.detail.countValue(summary.uncountedCount),
            },
            {
              key: 'variance',
              label: t.detail.variance,
              value: t.detail.countValue(summary.varianceCount),
            },
          ]}
        />
      </DetailBlock>
    );
  };

  return (
    <>
      {listBlock}
      {/*
       * 실사 정보 · 실사 상세만 — 입력은 정보 탭(재고 정보 · LOT 정보)의 [실사 입력]으로 옮겼고, 작은 탭이 하나만 남아 막대를
       * 걷었다(사용자 지시 2026-12-03). 위 목록 쪽 넘기기와는 줄로 갈라 둔다.
       */}
      {countId !== null && (
        <div className="stock-status-detail-block is-divided stock-status-count-subtabs">
          {countHead()}
          {detailBlock()}
        </div>
      )}

    </>
  );
};

