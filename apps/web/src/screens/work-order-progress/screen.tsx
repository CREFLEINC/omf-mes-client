import { AlertBanner, Breadcrumb, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

import { BasisBar } from './basis-bar';
import { DetailDialog } from './detail-dialog';
import { ProgressFilterBar } from './filter-bar';
import {
  CANCELLED_STATUS,
  PAGE_SIZE,
  type ProgressFilters,
  readFilters,
  readPage,
  readSelectedWorkOrderId,
  readSort,
  readView,
  toAppliedSearchParams,
  toProgressListQuery,
  toStatusCountQuery,
  withPage,
  withPeriod,
  withSelectedWorkOrder,
  withSort,
  withView,
} from './filters';
import { useItemNames, useProcessLookup, useProductionLineLookup, useShiftLookup } from './lookups';
import { PageNav } from './page-nav';
import { useFitToViewport } from '../../patterns/po-board';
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
  /** 「지금」. 감지기가 실행하는 날에 따라 결과가 달라지지 않게 밖에서 받는다. */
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

/** 일정 보기의 줄 순서 — 계획 시작이 이른 것부터. 날짜 축을 왼쪽에서 오른쪽으로 읽는 순서와 같다. */
const TIMELINE_SORT: SortState = { key: 'plannedStartAt', direction: 'asc' };

const nextSort = (current: SortState, key: SortKey): SortState =>
  current.key === key
    ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' }
    : { key, direction: 'asc' };

/**
 * W-02-08 W/O 진행현황 조회.
 *
 * **주소가 화면의 상태다.** 조건·정렬·쪽·고른 W/O 를 전부 주소에 둔다 — 그래야 새로고침과
 * 공유가 같은 화면으로 되돌아온다.
 *
 * **주소 키의 수명 — 무엇이 바뀔 때 무엇을 비우는가.**
 *
 * | # | 조작 | 조건 | `sort` | `page` | `workOrderId` |
 * | :-: | --- | :-: | :-: | :-: | :-: |
 * | 1 | 조회·초기화 | 바뀐다 | **유지** | **첫 쪽** | **비운다** |
 * | 2 | 정렬 바꾸기 | 유지 | 바뀐다 | **첫 쪽** | 유지 |
 * | 3 | 쪽 이동 | 유지 | 유지 | 옮긴 쪽 | 유지 |
 * | 4 | 고르기·닫기 | 유지 | 유지 | 유지 | 넣고 뺀다 |
 * | 5 | 새로고침 | 유지 | 유지 | 유지 | 유지 |
 * | 6 | 보기 바꾸기(표 · 일정) | 유지 | 유지 | **첫 쪽** | 유지 |
 *
 * 상태 칩을 누르는 것은 1행이다 — 조건 줄의 [조회]와 같은 길로 건다.
 *
 * - **1행** 조건이 바뀌면 그 W/O 는 결과에 없을 수 있다 — 남겨 두면 목록에 없는 건의 상세가
 *   열린 채로 뜬다. 정렬은 「무엇을 보나」가 아니라 「어떻게 늘어놓나」라 빼앗지 않는다.
 * - **2행** 순서가 바뀌면 2쪽의 내용이 통째로 달라진다.
 * - **3·4행** 상세를 여는 것은 보이는 줄을 바꾸지 않고, 쪽을 옮기는 것은 무엇을 골랐는지를
 *   바꾸지 않는다 — 서로를 건드리지 않는다.
 * - **5행** 새로고침은 **같은 조회를 다시 하는 것**이다. 무언가를 비우면 조건 변경으로 둔갑한다.
 * - **6행** 일정 보기는 계획 시작 순으로 다시 받아 쪽의 내용이 달라진다. 표로 돌아오면 고른 정렬이 그대로다.
 *
 * ⛔ **자동 갱신이 없어**(L-6) 기준 시각이 값의 일부다(L-5). 그 기준은 **받아 낸 시각**이지
 * 「지금」이 아니다 — 실패해도 앞서 받은 것이 보이므로 낡은 수에 새 시각이 붙는다.
 */
export const WorkOrderProgressScreen = ({ now }: WorkOrderProgressScreenProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const today = now ?? new Date();
  /* 시간대를 한 번만 읽어 넘긴다 — 변환 함수 안에서 읽으면 감지기가 환경을 검사하게 된다. */
  const offsetMinutes = -today.getTimezoneOffset();

  const filters = readFilters(searchParams, today);
  const { from: periodFrom, to: periodTo } = filters;
  const sort = readSort(searchParams, filters);
  const page = readPage(searchParams);
  /* 쪽 크기 — 품질 화면과 같은 10 · 20 · 50, 주소 `size`. 기본(50)은 적지 않는다(#360). */
  const pageSize = readPageSizeParam(searchParams, PAGE_SIZE);
  const selectedWorkOrderId = readSelectedWorkOrderId(searchParams);
  const view = readView(searchParams);

  /*
   * 화면이 실제로 거는 기간을 주소에 적는다 — 그래야 지금 화면을 그대로 공유할 수 있다.
   *
   * ⛔ 「주소에 값이 있는가」로 묻지 않는다. `?from=` 처럼 **비었거나 달력에 없는 값**이 들어
   * 있으면 화면은 기본 기간으로 되돌리는데(L-3), 주소는 그 사실을 모른 채 남는다 — 그 링크를
   * 받은 사람은 **주소와 다른 화면**을 보게 된다. 그래서 「적힌 값이 거는 값과 같은가」로 묻는다.
   */
  const isPeriodInAddress =
    searchParams.get('from') === filters.from && searchParams.get('to') === filters.to;
  useEffect(() => {
    if (isPeriodInAddress) return;

    setSearchParams((current) => withPeriod(current, { from: periodFrom, to: periodTo }), {
      replace: true,
    });
  }, [isPeriodInAddress, periodFrom, periodTo, setSearchParams]);

  const statuses = useWorkOrderStatusOptions();
  /*
   * 「취소 포함」을 끄면 마스터의 상태 가운데 취소만 빼고 조회한다(사용자 지시 2026-12-03). 받는 중이면 `null` — 조회를 미룬다.
   * 받지 못했으면 빼지 않는다(상태로 거를 수 없는 것과 같은 처지).
   */
  const statusCodes = statuses.isPending
    ? null
    : statuses.isUnavailable
      ? []
      : statuses.options.map((option) => option.value);
  const list = useWorkOrderProgressList(
    toProgressListQuery(
      filters,
      view === 'timeline' ? TIMELINE_SORT : sort,
      page,
      offsetMinutes,
      pageSize,
      statusCodes,
    ),
  );
  /* 상태를 골랐을 때만 나간다 — 고르지 않았으면 목록의 요약이 이미 상태 전체를 센 것이다. */
  const statusCounts = useWorkOrderStatusCounts(
    toStatusCountQuery(filters, offsetMinutes, statusCodes),
  );
  const crew = useWorkOrderCrew(selectedWorkOrderId);
  const lines = useProductionLineLookup();
  /* 교대 열 — 일정 · 표 두 보기(사용자 지시 2026-12-03). */
  const shifts = useShiftLookup();
  const processes = useProcessLookup();

  /* ⛔ 「지금」이 아니라 **받아 낸 시각**이다 — 실패해도 낡은 수에 새 시각이 붙지 않는다. */
  const basisAt = list.dataUpdatedAt > 0 ? new Date(list.dataUpdatedAt) : today;
  const workOrders = list.data?.items ?? [];
  /*
   * 고른 W/O 가 이 쪽의 몇째 줄인가 — 상세 창의 [이전 W/O] · [다음 W/O] 가 이 순서를 따라간다. 보이는 줄 순서 그대로다
   * (표는 고른 정렬, 일정 보기는 계획 시작 순). 쪽을 넘어가지는 않는다 — 쪽의 끝에서는 단추가 꺼진다.
   */
  const selectedIndex = workOrders.findIndex(
    (workOrder) => workOrder.workOrderId === selectedWorkOrderId,
  );
  const detail = useWorkOrderDetail(selectedWorkOrderId, workOrders[selectedIndex]);
  const rows = workOrders.map((workOrder) => toWorkOrderRow(workOrder, basisAt));

  /*
   * 품목 이름은 **이 쪽에 선 지시가 가리키는 번호마다** 묻는다 — 목록 한 쪽으로 풀면
   * 그 쪽 밖의 품목이 전부 「이름 확인 중」으로 굳는다(`lookups.ts`의 ⛔ 첫째).
   * 상세 창의 품목도 같은 자리에서 푼다 — 목록의 그 줄을 눌러 여는 창이라 번호가 이미 있다.
   */
  const items = useItemNames([
    ...workOrders.map((workOrder) => workOrder.itemId),
    ...(detail.data === undefined ? [] : [detail.data.itemId]),
  ]);
  const pageView = toPageView(list.data?.page ?? { page, size: pageSize, total: 0 }, rows.length);

  /* 「초기화」가 되돌리는 값 — 오늘에 기대므로 같은 함수로 만든다. 이와 다를 때만 「초기화」가 보인다. */
  const initialFilters: ProgressFilters = { ...defaultPeriod(today), ...EMPTY_CONDITIONS };

  const apply = (next: ProgressFilters): void => {
    /* 「취소 포함」을 끄면 골라 둔 취소 칩도 푼다 — 취소 칩이 숨는데 그 상태로 걸려 있으면 풀 길이 없다. */
    const statusCode =
      !next.includeCancelled && next.statusCode === CANCELLED_STATUS ? '' : next.statusCode;
    setSearchParams(toAppliedSearchParams(searchParams, { ...next, statusCode }, 1));
  };

  /* 상태 칩의 건수 — 상태를 뺀 조건 기준. 고른 상태가 없으면 목록의 요약이 곧 그것이다. */
  const countSummary = filters.statusCode === '' ? list.data?.summary : statusCounts.data;

  const itemLabel = (itemIdText: string): string => items.labelOf(itemIdText);
  const statusLabel = (statusCode: string): string => statuses.labelOf(statusCode);
  const lineLabel = (lineIdText: string): string => lines.labelOf(lineIdText);
  const select = (workOrderId: number): void => {
    /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-27 · #360). */
    setSearchParams(
      withSelectedWorkOrder(searchParams, workOrderId === selectedWorkOrderId ? null : workOrderId),
    );
  };
  /** 창을 닫지 않고 목록의 다른 줄로 넘긴다. 그 줄이 없으면 `null`. */
  const stepTo = (index: number): (() => void) | null => {
    const target = selectedIndex < 0 ? undefined : workOrders[index];
    if (target === undefined) return null;

    return () => {
      setSearchParams(withSelectedWorkOrder(searchParams, target.workOrderId));
    };
  };
  /* 상태 선택지를 받는 동안 미룬 조회도 받는 중으로 본다 — 빈 목록 안내가 번쩍 보이지 않게. */
  /*
   * 목록 묶음(상태 줄 · 표 · 쪽 이동)은 창 아래 끝에서 멈추고 줄은 표 안에서 구른다(사용자 지시 2026-12-05 — 다른 화면과
   * 같게). 보기(표 · 일정)나 「마지막 쪽 너머」 안내가 바뀌면 다시 잰다.
   */
  const { splitRef: listGroupRef, aboveRef: filterPaneRef } = useFitToViewport(
    `${view}-${String(pageView.isBeyondLast)}`,
  );
  const isListLoading = (list.isPending && list.fetchStatus !== 'idle') || statusCodes === null;

  /*
   * 쪽 이동 — 목록 상자 맨 아래 줄(작업계획 목록처럼 상자 안 · 사용자 지시 2026-12-05).
   * ⛔ 받지 못했으면 세우지 않는다. 세우면 「0건」이라고 **단언하게 되는데**, 실제로는 몇 건인지 모른다 — 실패를 「결과
   * 없음」으로 바꿔 읽게 만든다.
   */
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
    <>
      <div className="work-order-progress-workspace">
        {/*
         * 머리 한 줄 — 왼쪽에 탐색 경로, 오른쪽 끝에 마지막 갱신 시각과 갱신 단추(L-5 · L-6).
         * 큰 제목은 세우지 않고 경로만 둔다(사용자 지시 2026-11-28 · 작업계획 화면과 같다).
         */}
        <div className="work-order-progress-head">
          <Breadcrumb
            className="page-crumb"
            aria-label={messages.common.shell.breadcrumb}
            items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
          />
          <BasisBar
            basisAt={basisAt}
            onRefresh={() => {
              void queryClient.invalidateQueries({ queryKey: workOrderProgressKeys.all });
            }}
          />
        </div>

        <section
          ref={filterPaneRef}
          className="pane work-order-progress-pane"
          aria-label={t.filters.legend}
        >
          {/* ⛔ 결과가 없어도 조건 줄을 감추지 않는다 — 조건을 고칠 수단이 사라지면 안 된다. */}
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
          />
        </section>

        {/* ⛔ 「결과가 없습니다」로만 두면 조건이 잘못된 줄 알고 조건을 더 만지게 된다. */}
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

        <div ref={listGroupRef} className="work-order-progress-list-group">
          {/* 상태 조건 칩(C-17)과 보기 전환을 한 줄에 — 칩은 왼쪽, 전환은 오른쪽 끝. */}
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
            {/* 요약 — 조건에 맞는 W/O 전체 기준(쪽과 무관). 상태 라디오와 같은 줄(사용자 지시 2026-12-05). 받지 못했으면 칸째 없다. */}
            <SummaryBar summary={list.data?.summary} />
            <ViewToggle
              view={view}
              onChange={(next) => {
                setSearchParams(withView(searchParams, next));
              }}
            />
          </div>

          {view === 'timeline' ? (
            <WorkOrderTimeline
              axis={toTimelineAxis(periodDays(filters))}
              basisAt={basisAt}
              isError={list.isError}
              isLoading={isListLoading}
              itemLabel={itemLabel}
              rows={rows}
              selectedWorkOrderId={selectedWorkOrderId}
              statusLabel={statusLabel}
              rowOffset={(page - 1) * pageSize}
              shiftLabel={(shiftIdText) => shifts.labelOf(shiftIdText)}
              onSelect={select}
              footer={pageNavRow}
            />
          ) : (
            <WorkOrderTable
              isError={list.isError}
              isLoading={isListLoading}
              itemLabel={itemLabel}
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
              footer={pageNavRow}
            />
          )}
        </div>
      </div>

      <DetailDialog
        isError={detail.isError}
        isLoading={selectedWorkOrderId !== null && detail.isPending}
        isOpen={selectedWorkOrderId !== null}
        itemLabel={itemLabel}
        lineLabel={lineLabel}
        statusLabel={statusLabel}
        workOrder={detail.data ?? null}
        onNext={stepTo(selectedIndex + 1)}
        onPrev={stepTo(selectedIndex - 1)}
        crew={{
          data: crew.data,
          isLoading: selectedWorkOrderId !== null && crew.isPending,
          isError: crew.isError,
        }}
        onClose={() => {
          setSearchParams(withSelectedWorkOrder(searchParams, null));
        }}
      />
    </>
  );
};
