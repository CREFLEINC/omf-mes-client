import {
  Button,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  useToast,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useId, useState, type ReactNode } from 'react';

import { useColumnOrder } from '../../patterns/column-grip-order';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { hasChangedFilters } from '../../patterns/filter-more';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { SaveErrorBanner } from '../../patterns/master';
import { SelectableTable } from '../../patterns/selectable-table';
import type { StockScope } from '../../patterns/stock-scope';
import { CloseConfirmDialog } from '../stocktaking/close-confirm-dialog';
import { closeBlockReason } from '../stocktaking/close-guard';
import { toCountClose } from '../stocktaking/close-request';
import { codeNameOf, useStocktakingCodeLists } from '../stocktaking/code-options';
import { useInventoryCountClose } from '../stocktaking/queries';
import type { CountView } from '../stocktaking/types';
import {
  useCountStatusNames,
  useWarehouseCounts,
  DEFAULT_COUNT_SORT,
  type CountSortKey,
} from './count-queries';
import { DetailBlock, InfoTable, PickEmpty } from './detail-block';
import { LoadErrorBanner } from './load-error-banner';
import { PageNav } from './page-nav';
import { toPageView } from './pagination';
import { LIST_PAGE_SIZES, type ListPageSize } from './filters';
import type { StockCountState } from './use-stock-count';

const t = messages.stocktaking;
const ts = t.inStatus;

/** ③ 실사 입력이 보이는 대상 — 왼쪽에서 고른 줄(보기마다 다르다) 또는 미실사 위치 목록에서 고른 위치(명세 1-2). */
export type CountTarget =
  | {
      kind: 'location';
      locationId: number;
      /** 위치별 보기에서 고른 행의 품목 · LOT — 접혀 있어도 그 줄은 펴 둔다. */
      focus: { itemId: number; lotId: number | null } | null;
    }
  | { kind: 'item'; itemId: number }
  | { kind: 'lot'; itemId: number; lotId: number | null };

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

/*
 * 실사 상태 표식의 색 — 진행 중은 파랑, 마감(완료)은 초록, 그 밖은 회색(다른 화면 상태 표식과 같은 짝).
 * 값은 계약이 적은 상태 코드(계획 PLANNED · 진행 IN_PROGRESS · 완료 COMPLETED)다.
 */
const statusToneOf = (statusCode: string): 'info' | 'success' | 'idle' =>
  statusCode === 'IN_PROGRESS' ? 'info' : statusCode === 'COMPLETED' ? 'success' : 'idle';

/** 계획일 머리글을 누른 다음 정렬 — 서버가 늘 정렬하므로 「정렬 없음」이 없다(내림 ↔ 오름만 오간다). */
const nextCountSort = (next: SortState | null): CountSortKey =>
  next !== null && next.key === 'plannedDate' && next.direction === 'descending'
    ? 'plannedDate,desc'
    : 'plannedDate,asc';

export interface CountPaneProps {
  scope: StockScope;
  warehouseId: number | null;
  warehouseLabel: string;
  state: StockCountState;
  /** 저장 안 한 입력이 있으면 버릴지 먼저 묻고 옮긴다(부록 A). */
  guard: (action: () => void) => void;
  /** 상하 배치(상세 칸이 넓다) — 실사번호 · 창고를 한 줄 두 짝으로 둔다(사용자 지시 2026-12-03). */
  isStacked?: boolean;
  onSelectCount: (inventoryCountId: number) => void;
  /** 고른 실사를 다시 눌러 푼다(사용자 지시 2026-12-03). */
  onDeselectCount: () => void;
  /** [재고 조정] — 현황 관리의 재고조정 창을 이 실사(차이 있는 줄)로 연다(omf-all-around#394). */
  onAdjustCount: (count: { inventoryCountId: number; warehouseId: number; countNo: string }) => void;
}

/**
 * 「실사 이력」 탭(omf-all-around#393) — ① 실사 목록 · ② 실사 정보 · 실사 상세(입력은 정보 탭 · 사용자 지시 2026-12-03).
 * 재고실사 탭의 조회 · 개시 · 저장 · 마감을 그대로 부르고, 자리만 현황 관리 오른쪽으로 옮겼다(부록 A).
 */
export const CountPane = ({
  scope,
  warehouseId,
  warehouseLabel,
  state,
  guard,
  isStacked = false,
  onSelectCount,
  onDeselectCount,
  onAdjustCount,
}: CountPaneProps) => {
  const toast = useToast();
  const reasonIdRoot = useId();
  const statusNames = useCountStatusNames();
  const codeLists = useStocktakingCodeLists();

  /* ① 실사 목록 — 조건은 이 탭 안에서만 쓴다(주소에 싣지 않는다). */
  const [draftFilters, setDraftFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listFilters, setListFilters] = useState<CountListFilters>(EMPTY_LIST_FILTERS);
  const [listPage, setListPage] = useState(1);
  const [listSize, setListSize] = useState<ListPageSize>(10);
  const [listSort, setListSort] = useState<CountSortKey>(DEFAULT_COUNT_SORT);
  const list = useWarehouseCounts(
    warehouseId === null
      ? null
      : {
          warehouseId,
          ...(listFilters.from === '' ? {} : { plannedDateFrom: listFilters.from }),
          ...(listFilters.to === '' ? {} : { plannedDateTo: listFilters.to }),
          ...(listFilters.inProgressOnly ? { inProgressOnly: true as const } : {}),
          sort: listSort,
          page: listPage,
          size: listSize,
        },
  );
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

  const countId = state.selectedCountId;
  const detail = state.detail;

  /* ② 마감 — 재고실사 탭의 확인 창 · 낙관적 잠금 · 영업일을 그대로 쓴다. */
  const [isCloseConfirmVisible, setCloseConfirmVisible] = useState(false);
  const close = useInventoryCountClose({
    inventoryCountId: countId,
    onSuccess: () => {
      if (countId !== null) state.markClosed(countId);
      toast.show({ variant: 'success', description: ts.closedToast });
    },
  });

  /* 마감 실패는 그 실사에 매인 사실이다 — 실사가 바뀌면 거둔다. */
  useEffect(() => {
    setCloseConfirmVisible(false);
    if (close.error !== null) close.reset();
  }, [countId]);
  const isWorking = close.isSaving;

  /* ---------- ① ---------- */
  /* 「진행」 칩의 건수 — 지금 조회 기간 안의 진행 중 실사 수(품질 상태 칩이 조건 안의 건수를 보이는 것과 같다). */
  const inProgressTotal = useWarehouseCounts(
    warehouseId === null
      ? null
      : {
          warehouseId,
          ...(listFilters.from === '' ? {} : { plannedDateFrom: listFilters.from }),
          ...(listFilters.to === '' ? {} : { plannedDateTo: listFilters.to }),
          inProgressOnly: true,
          size: 1,
        },
  ).data?.page.total;
  const listTitle = `${ts.listTitle}${list.data === undefined ? '' : ` ${messages.common.paneList.count(list.data.page.total)}`}`;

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
              <Button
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
                if (isWorking) return;

                /* 고른 실사를 다시 누르면 푼다 — 왼쪽 목록과 같다. 저장 안 한 입력이 있으면 버릴지 먼저 묻는다. */
                guard(() => {
                  if (row.inventoryCountId === countId) onDeselectCount();
                  else onSelectCount(row.inventoryCountId);
                });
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

  /* ---------- 고른 실사 머리 줄 — 실사번호 · 상태 · [차이 조정] · [마감](어느 작은 탭에서도 보인다 · 사용자 결정 2026-12-03) ---------- */
  const closeReasonId = `${reasonIdRoot}-close`;

  const countHead = (): ReactNode => {
    if (detail === undefined) return null;

    const { summary } = detail;
    const reasonCode = summary.closeBlockedReasonCode ?? null;
    const canClose =
      state.isActive &&
      (summary.closable ?? closeBlockReason({ summary, hasClosedInSession: false }) === null);
    const canAdjust =
      state.isActive &&
      (reasonCode === 'VARIANCE_UNADJUSTED' ||
        (reasonCode === 'COUNT_REMAINING' && summary.varianceCount > 0));
    /* 마감한 실사는 상태 표식이 이미 말한다 — 단추와 막힌 까닭을 내지 않는다. */
    const closeReason =
      !state.isActive || canClose
        ? null
        : reasonCode === 'COUNT_REMAINING'
          ? ts.closeReasons.COUNT_REMAINING(summary.uncountedCount)
          : reasonCode === 'VARIANCE_UNADJUSTED'
            ? ts.closeReasons.VARIANCE_UNADJUSTED
            : reasonCode === 'STATE_LOCKED'
              ? ts.closeReasons.STATE_LOCKED
              : reasonCode === 'ALREADY_CLOSED'
                ? ts.closeReasons.ALREADY_CLOSED
                : ts.closeReasons.unknown;
    /* 실사하지 않은 항목이 남았으면 할 수 있는 일이 실사 입력뿐이다 — [차이 조정] · [마감]을 내지 않는다(사용자 지시 2026-12-03). */
    const showActions = state.isActive && reasonCode !== 'COUNT_REMAINING';
    /* 이 화면에서 막 마감했으면 서버 상태를 다시 읽기 전에도 마감으로 보인다. */
    const statusCode = state.isClosed ? 'COMPLETED' : detail.count.statusCode;

    return (
      <section className="stock-status-count-head" aria-label={ts.countInfoTitle}>
        {/* 제목 줄 — 「실사 정보」(재고 정보 제목과 같은 모양) · 마감이 막힌 까닭 띠 · 오른쪽 끝 단추(사용자 지시 2026-12-03). */}
        <div className="stock-status-detail-head stock-status-count-head-title">
          <h3 className="stock-status-detail-title">{ts.countInfoTitle}</h3>
          {closeReason !== null && (
            <p
              id={closeReasonId}
              className="iqc-inspection-action-note stock-status-count-head-note"
              data-tone="warning"
              role="status"
            >
              <Icon name="warning" size={16} aria-hidden />
              {closeReason}
            </p>
          )}
          {showActions && (
            <div className="filter-actions stock-status-count-head-actions">
              <Button
                variant="outlined"
                size="sm"
                disabled={!canAdjust || isWorking}
                onClick={() => {
                  guard(() => {
                    onAdjustCount({
                      inventoryCountId: detail.count.inventoryCountId,
                      warehouseId: detail.count.warehouseId,
                      countNo: detail.count.inventoryCountNo,
                    });
                  });
                }}
              >
                {ts.adjustVariance}
              </Button>
              <Button
                size="sm"
                disabled={!canClose || isWorking}
                loading={close.isSaving}
                aria-describedby={closeReason === null ? undefined : closeReasonId}
                onClick={() => {
                  setCloseConfirmVisible(true);
                }}
              >
                {t.actions.close}
              </Button>
            </div>
          )}
        </div>
        {/* 재고 정보 탭과 같은 항목 | 값 표 — 실사번호 · 창고는 한 줄씩, 나머지는 둘씩 짝(사용자 시안 2026-12-03). */}
        <InfoTable
          label={ts.countInfoTitle}
          items={[
            {
              key: 'no',
              label: t.table.inventoryCountNo,
              value: <strong className="stock-status-item-code">{detail.count.inventoryCountNo}</strong>,
              wide: !isStacked,
            },
            { key: 'warehouse', label: t.table.warehouse, value: warehouseLabel, wide: !isStacked },
            {
              key: 'type',
              label: t.table.countType,
              value: codeNameOf(codeLists.names.countType, detail.count.countTypeCode),
            },
            { key: 'status', label: t.table.status, value: statusBadge(statusCode) },
            { key: 'planned', label: t.table.plannedDate, value: detail.count.plannedDate },
            {
              key: 'blind',
              label: t.table.blindCount,
              value: detail.count.blindCount ? blindBadge : null,
            },
          ]}
        />
        <SaveErrorBanner
          error={close.error}
          onReload={() => {
            void state.detailQuery.refetch();
          }}
        />
        {close.error?.kind === 'network' && <p className="field-error">{t.notes.closeRecheck}</p>}
      </section>
    );
  };

  /* ---------- ② ---------- */
  const detailBlock = (): ReactNode => {
    if (state.isNotFound) {
      return (
        <DetailBlock title={ts.detailTitle} hideTitle>
          <EmptyState size="sm" live title={ts.notFoundTitle} description={ts.notFoundDescription} />
        </DetailBlock>
      );
    }

    if (countId === null) return null;

    if (state.detailQuery.isError) {
      return (
        <DetailBlock title={ts.detailTitle} hideTitle>
          <LoadErrorBanner
            error={state.detailQuery.error}
            onRetry={() => {
              void state.detailQuery.refetch();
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

  if (warehouseId === null) {
    return <PickEmpty title={ts.noWarehouseTitle} description={ts.noCountsDescription} />;
  }

  return (
    <>
      {listBlock}
      {/*
       * 실사 정보 · 실사 상세만 — 입력은 정보 탭(재고 정보 · LOT 정보)의 [실사 입력]으로 옮겼고, 작은 탭이 하나만 남아 막대를
       * 걷었다(사용자 지시 2026-12-03). 위 목록 쪽 넘기기와는 줄로 갈라 둔다.
       */}
      {(countId !== null || state.isNotFound) && (
        <div className="stock-status-detail-block is-divided stock-status-count-subtabs">
          {countHead()}
          {detailBlock()}
        </div>
      )}

      {isCloseConfirmVisible && detail !== undefined && (
        <CloseConfirmDialog
          summary={{
            countNo: detail.count.inventoryCountNo,
            warehouseName: warehouseLabel,
            plannedDate: detail.count.plannedDate,
            summary: detail.summary,
          }}
          onConfirm={() => {
            setCloseConfirmVisible(false);

            if (isWorking || detail.summary.closable === false) return;

            close.write(toCountClose(new Date()));
          }}
          onClose={() => {
            setCloseConfirmVisible(false);
          }}
        />
      )}
    </>
  );
};

