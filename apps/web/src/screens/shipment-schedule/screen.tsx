import { AlertBanner, type SortState } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { LoadErrorBanner } from './load-error-banner';
import {
  describeReference,
  toReference,
  useBusinessUnitOptions,
  useCustomerOptions,
  useShipToPartnerOptions,
  type DataScope,
  type LookupResult,
} from './lookups';
import { ShipmentDetailPane } from './detail-pane';
import { useLinkedRequest } from './shipment-queries';
import { PageNav } from './page-nav';
import { BoardFrame } from '../../patterns/board-frame';
import { PAGE_SIZES } from '../../patterns/page-nav';
import { usePageSizeSearchParams } from '../../patterns/page-nav/page-size-param';
import { toPageView } from './pagination';
import {
  EMPTY_PERIOD,
  readPeriodOrDefault,
  toPeriodQuery,
  validatePeriod,
  type PeriodInput,
} from './period';
import { PrintPreviewDialog } from './print-preview';
import { useItemLabels, useShipmentRequestDetail, useShipmentScheduleList } from './queries';
import { sessionKeys, type Session } from '../../patterns/session';
import { ShipmentFilterBar } from './shipment-filter-bar';
import { ShipmentTable } from './shipment-table';
import { nextSortKey, readSortKey, toSortQuery } from './sort';
import { SHIPMENT_PROGRESS_CODES } from './status-options';
import type { SelectOption, ShipmentRequestView } from './types';
import {
  EMPTY_FILTERS,
  readFilters,
  readPage,
  toFilterQuery,
  toSearchParams,
  type ShipmentFilters,
} from './filters';

const t = messages.shipmentSchedule;

/** 목록 쪽 크기 기본 — 계약 `size` 기본 50(종전에는 싣지 않아 이 값이었다 · #360). */
const LIST_PAGE_SIZE = 50;

/** 참조가 매 렌더 새로 만들어지면 이 값을 의존성에 둔 계산이 멈추지 않는다. */
const EMPTY_ROWS: ShipmentRequestView[] = [];
const NO_SCOPES: readonly DataScope[] = [];
const NO_COUNTS: Readonly<Record<string, number>> = {};

const POSITIVE_INTEGER = /^\d+$/;

/** 주소의 번호 — 양의 정수만 받는다(결재함 [열기] · 옛 주소 `/shipment/shipment-confirm`). */
const readLinkId = (raw: string | null): number | null =>
  raw !== null && POSITIVE_INTEGER.test(raw) && Number(raw) >= 1 ? Number(raw) : null;

/**
 * 「출하 취소(송신 전)」(`W-04-12`) 권한 — 취소 요청 · 실행 · 미확정 확정을 이 화면이 맡는다(피처 012 R-6 · FR-024).
 * 세션이 권한 목록을 주지 않았으면(모름) 막지 않는다 — 서버가 403 으로 막는다(`web-access.ts` 와 같은 규율).
 */
const CANCEL_PERMISSION = 'W-04-12';

const toSelectOptions = (lookup: LookupResult): SelectOption[] =>
  lookup.entries.map((entry) => ({
    value: entry.value,
    label: entry.label,
  }));

/**
 * W-04-02 컨테이너 — **출하(도메인 04)의 첫 화면**이다.
 *
 * 짜임은 입고 관리와 같다(사용자 결정 2026-12-09 안 A) — 위 조회 조건 상자, 아래 왼쪽 목록 | 오른쪽 상세 구획
 * (`BoardFrame` · `BoardTable`). 종전에는 한 장 목록에 11열, 지시서 번호를 누르면 오른쪽 덮개 창이 열렸다.
 *
 * 조회 조건은 전부 주소가 소유한다 — 새로고침·뒤로가기·공유가 같은 결과를 낸다.
 *
 * **주소 키의 수명 — 무엇이 바뀔 때 무엇을 비우는가.**
 *
 * | # | 조작 | `page` | 왜 |
 * | :-: | --- | --- | --- |
 * | 1 | 조건·기간·정렬 변경 · 초기화 | **첫 쪽으로** | 결과가 통째로 달라진다 |
 * | 2 | 쪽 이동 | 옮긴 쪽 | 다른 행이 온다 |
 *
 * 고른 지시서는 주소에 두지 않는다 — 조건 · 쪽이 바뀌어도 상세는 그대로 남는다(결재함 [열기]로 온 지시서처럼 목록 밖일 수 있다).
 */
export const ShipmentScheduleScreen = () => {
  /* 쪽 크기 — 품질 화면과 같은 10 · 20 · 50, 주소 `size`. 기본(서버 기본 50)은 싣지도 적지도 않는다(#360). */
  const { searchParams, setSearchParams, pageSize, changePageSize } =
    usePageSizeSearchParams(LIST_PAGE_SIZE);
  /*
   * 인쇄한 사람 — 로그인 세션의 사용자 이름(시안 Print-Preview). 세션 공급자 밖에서 그리는 시험도 있어
   * 던지는 `useSession` 대신 이미 받아 둔 세션 값을 읽는다(없으면 빈 값).
   */
  const session = useQueryClient().getQueryData<Session>(sessionKeys.current) ?? null;

  const period = useMemo<PeriodInput>(() => readPeriodOrDefault(searchParams), [searchParams]);
  const filters = useMemo<ShipmentFilters>(() => readFilters(searchParams), [searchParams]);
  const page = readPage(searchParams);
  const sortKey = readSortKey(searchParams.get('sort'));

  /*
   * **출하일 시작이 없으면 조회하지 않는다**(L-3 필수) — W-01-09와 반대다. `periodReason`이
   * `null`이 아니면 그 사유를 조건 줄이 이미 밝히므로 여기서 되풀이하지 않는다.
   */
  const periodReason = validatePeriod(period);
  const listQuery =
    periodReason === null
      ? {
          ...toPeriodQuery(period),
          ...toFilterQuery(filters),
          ...toSortQuery(sortKey),
          ...(page > 1 ? { page } : {}),
          ...(pageSize === LIST_PAGE_SIZE ? {} : { size: pageSize }),
        }
      : null;

  const list = useShipmentScheduleList(listQuery);
  const rows = list.data?.items ?? EMPTY_ROWS;
  const pageView = toPageView(list.data?.page ?? { page, size: 0, total: 0 }, rows.length);

  const customers = useCustomerOptions();
  const shipToPartners = useShipToPartnerOptions();
  /* 피처 012 — 사업부 거르기 선택지(계정 범위) · 「출하」 칸 권한. */
  const scopes = session?.scopes ?? NO_SCOPES;
  const businessUnits = useBusinessUnitOptions(scopes);
  const canAct =
    session?.permissions === undefined || session.permissions.includes(CANCEL_PERMISSION);
  /* 피처 010 — 고른 지시서(오른쪽 상세) · 인쇄 미리 보기. */
  const [detailRequestId, setDetailRequestId] = useState<number | null>(null);
  const [isPrinting, setIsPrinting] = useState(false);
  const requestDetail = useShipmentRequestDetail(detailRequestId);
  const itemLabel = useItemLabels((requestDetail.data?.lines ?? []).map((line) => line.itemId));

  /*
   * 피처 012 FR-021 · R-7 — 결재함 [열기](`?approvalRequestId=`)와 옛 주소(`?shipmentId=`)로 들어오면 그 출하의 지시서
   * 상세를 연다. 목록 기간과 무관하게 연다(빈 곳 ⑦).
   */
  const linkApprovalId = readLinkId(searchParams.get('approvalRequestId'));
  const linkShipmentId = readLinkId(searchParams.get('shipmentId'));
  const linked = useLinkedRequest({
    approvalRequestId: linkApprovalId,
    shipmentId: linkShipmentId,
  });
  const [openedFrom, setOpenedFrom] = useState<'approval' | 'shipment' | null>(null);

  useEffect(() => {
    if (linked.data === undefined || linked.data === null) return;

    setIsPrinting(false);
    setDetailRequestId(linked.data.shipmentRequestId);
    setOpenedFrom(linkApprovalId === null ? 'shipment' : 'approval');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linked.data]);

  const linkMissing =
    (linkApprovalId !== null || linkShipmentId !== null) &&
    (linked.isError || (linked.isSuccess && linked.data === null));

  /* 열어 둔 지시서가 목록 기간 밖이면 목록 위에 띠로 알린다 — 목록에서 그 줄을 찾지 못해 헤매지 않게(빈 곳 ⑦). */
  const openedOutOfPeriod =
    openedFrom !== null &&
    requestDetail.data !== undefined &&
    requestDetail.data.shipmentRequestId === detailRequestId &&
    (requestDetail.data.requestedShipDate < period.from ||
      (period.to !== '' && requestDetail.data.requestedShipDate > period.to));
  /**
   * 조건을 주소에 반영한다. 주소가 정본이라 조회는 주소가 바뀐 결과로 일어난다.
   * **조건·정렬이 바뀌면 쪽을 첫 쪽으로 되돌린다** — 3쪽을 보다가 조건을 좁히거나 정렬을
   * 바꾸면 결과가 3쪽에 못 미쳐 사용자에게는 「아무것도 없다」로 보인다.
   */
  const applyQuery = (
    nextPeriod: PeriodInput,
    nextFilters: ShipmentFilters,
    nextSort: ReturnType<typeof readSortKey>,
    nextPage = 1,
  ): void => {
    setSearchParams(toSearchParams(nextPeriod, nextFilters, nextSort, nextPage));
  };

  const changeSort = (next: SortState | null): void => {
    applyQuery(period, filters, nextSortKey(sortKey, next));
  };

  const customerReference = toReference(
    customers,
    filters.customer === '' ? null : Number(filters.customer),
  );
  const shipToPartnerReference = toReference(
    shipToPartners,
    filters.shipToPartner === '' ? null : Number(filters.shipToPartner),
  );

  const retryReferences = (): void => {
    customers.refetch();
    shipToPartners.refetch();
  };

  const filterBar = (
    <div className="pane po-board-filter shipment-schedule-filter-stack">
      <ShipmentFilterBar
        appliedPeriod={period}
        appliedFilters={filters}
        businessUnitOptions={toSelectOptions(businessUnits)}
        customerOptions={toSelectOptions(customers)}
        shipToPartnerOptions={toSelectOptions(shipToPartners)}
        progressOptions={SHIPMENT_PROGRESS_CODES}
        erpCounts={list.data?.erpSendStatusCounts ?? NO_COUNTS}
        chipNames={{
          customer: describeReference(customerReference),
          shipToPartner: describeReference(shipToPartnerReference),
        }}
        onSearch={(nextPeriod, nextFilters) => {
          applyQuery(nextPeriod, nextFilters, sortKey);
        }}
        onRemoveFilter={(key) => {
          applyQuery(period, { ...filters, [key]: '' }, sortKey);
        }}
        onReset={() => {
          applyQuery(EMPTY_PERIOD, EMPTY_FILTERS, null);
        }}
      />
    </div>
  );

  const listContent = (
    <>
      {linkMissing && <AlertBanner variant="warning" title={t.bu012.linkedNotFound} />}
      {openedOutOfPeriod && requestDetail.data !== undefined && (
        <AlertBanner
          variant="info"
          title={t.bu012.outOfPeriod(requestDetail.data.shipmentRequestNo)}
        />
      )}
      {list.isError ? (
        <LoadErrorBanner
          error={list.error}
          onRetry={() => {
            void list.refetch();
          }}
        />
      ) : (
        <>
          <ShipmentTable
            rows={rows}
            erpFiltered={filters.erp !== ''}
            isLoading={list.isPending && listQuery !== null}
            hasQuery={listQuery !== null}
            isBeyondLast={pageView.isBeyondLast}
            sortKey={sortKey}
            onSortChange={changeSort}
            customerLookup={customers}
            onFirstPage={() => {
              applyQuery(period, filters, sortKey);
            }}
            onRetryReferences={retryReferences}
            openedId={detailRequestId}
            onOpen={(shipmentRequestId) => {
              setIsPrinting(false);
              setDetailRequestId(shipmentRequestId);
              setOpenedFrom(null);
            }}
            onClose={() => {
              setDetailRequestId(null);
              setOpenedFrom(null);
            }}
          />
          {listQuery !== null && !list.isPending && (
            <PageNav
              view={pageView}
              onChange={(nextPage) => {
                applyQuery(period, filters, sortKey, nextPage);
              }}
              sizes={PAGE_SIZES}
              onChangeSize={(size) => {
                changePageSize(size);
              }}
            />
          )}
        </>
      )}
    </>
  );

  return (
    <>
      {/* 화면 제목 줄(경로 · 큰 제목)은 두지 않는다 — 다른 목록 화면과 같다(#360). */}
      <BoardFrame
        splitKey="omf-mes:shipment-schedule:split"
        /* 목록 7열이 줄지 않는 몫 — 1728 폭에서 고객 칸이 남고 상세 출하 품목 표도 들어간다. */
        initialRatio={0.55}
        splitter={{
          label: t.board.splitter,
          collapseLabel: t.board.listCollapse,
          expandLabel: t.board.listExpand,
        }}
        above={{ label: t.board.filters, content: filterBar }}
        list={{
          label: t.panes.list,
          count: listQuery === null || list.data === undefined ? undefined : pageView.total,
          content: listContent,
        }}
        detail={{
          label: t.board.detail,
          openKey: detailRequestId === null ? null : String(detailRequestId),
          content: (
            <ShipmentDetailPane
              requestId={detailRequestId}
              detail={requestDetail.data}
              error={requestDetail.isError ? requestDetail.error : null}
              onRetry={() => {
                void requestDetail.refetch();
              }}
              names={{
                customer: describeReference(
                  toReference(customers, requestDetail.data?.customerId ?? null),
                ),
                shipToPartner: describeReference(
                  toReference(shipToPartners, requestDetail.data?.shipToPartnerId ?? null),
                ),
              }}
              itemLabel={itemLabel}
              canAct={canAct}
              linkedBanner={
                openedFrom === 'approval' ? (
                  <AlertBanner variant="info" title={t.bu012.fromApproval}>
                    {t.bu012.fromApprovalNote}
                  </AlertBanner>
                ) : null
              }
              onPrint={() => {
                setIsPrinting(true);
              }}
            />
          ),
        }}
      />

      {detailRequestId !== null && isPrinting && requestDetail.data !== undefined && (
        <PrintPreviewDialog
          detail={requestDetail.data}
          names={{
            customer: describeReference(toReference(customers, requestDetail.data.customerId)),
            shipToPartner: describeReference(
              toReference(shipToPartners, requestDetail.data.shipToPartnerId),
            ),
            businessUnit:
              requestDetail.data.businessUnit?.businessUnitName ?? t.bu012.noBusinessUnit,
            item: (itemId) => {
              const label = itemLabel(itemId);
              return label === null ? String(itemId) : `${label.code} ${label.name}`;
            },
            printedBy: session?.userName ?? '',
          }}
          onClose={() => {
            setIsPrinting(false);
          }}
        />
      )}
    </>
  );
};
