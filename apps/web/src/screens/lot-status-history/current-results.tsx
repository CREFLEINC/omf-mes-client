import {
  AlertBanner,
  Button,
  Chip,
  type Column,
  EmptyState,
  Icon,
  SkeletonText,
  Table,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';

import { toLotStatusSort, toTableSort } from './current-sort';
import {
  ALL_LOT_TYPES,
  type InboundLotRef,
  type LotFilters,
  type LotStatusSort,
  LOT_PAGE_SIZES,
  type LotPageSize,
  WIP_LOT_TYPE,
} from './filters';
import type { FilterOption } from './lot-filter-bar';
import { codeName, lotStatusTone, useLotHoldReasonOptions } from './options';
import { RefreshStatus } from './refresh-status';
import { useUomCodeOf, withUom } from './uoms';
import { useLotStatusList, useLotStatusSummary } from './queries';
import { useItemNameSources } from './reference-options';
import { lotStatusRowKey, type LotStatusRow } from './types';
import { useColumnOrder } from '../../patterns/column-grip-order';
import { PageNav } from '../../patterns/page-nav';
import { PaneListHead, type PaneCollapse } from '../../patterns/po-board';
import { useFitColumns } from '../../patterns/column-fit';
import { useColumnWidths } from '../../patterns/column-resize';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';
import { LotNo } from '../lot-trace/trace-table';

import './layout.css';

const t = messages.lotStatusHistory;
const EMPTY = '—';

const formatDateTime = (value: string | null): string => {
  if (value === null) return EMPTY;
  return formatPlantDateTime(value) ?? value;
};

const knownLabel = (options: readonly FilterOption[], value: string): string | undefined =>
  options.find((option) => option.value === value)?.label;

const statusLabel = (options: readonly FilterOption[], value: string): string =>
  knownLabel(options, value) ?? t.values.unlisted(value);

const quantity = (value: number | null): string =>
  value === null ? EMPTY : new Intl.NumberFormat('ko-KR').format(value);

/** 칸 안 한 줄 — 넘치면 말줄임하고 전체 값은 title 로(app.css .lot-status-one-line). */
const OneLine = ({ text }: { text: string }) => (
  <span className="lot-status-one-line" title={text}>
    {text}
  </span>
);

interface CurrentResultsProps {
  /** 목록 접기(제목 줄 「목록 접기」 · #350) — 건수는 이 목록이 채운다. */
  collapse: PaneCollapse;
  /** 목록 건수를 화면에 알린다 — 접힌 「목록」 탭이 건수를 보인다(#350). */
  onTotalChange: (total: number | undefined) => void;
  filters: LotFilters;
  page: number;
  statusOptions: readonly FilterOption[];
  lotTypeOptions: readonly FilterOption[];
  onSortChange: (sort: LotStatusSort) => void;
  onPageChange: (page: number) => void;
  /** 한 쪽에 보일 LOT 수(20 · 50 · 100) — 바꾸면 첫 쪽으로 간다. */
  pageSize: LotPageSize;
  onPageSizeChange: (size: LotPageSize) => void;
  onSelectLot: (lotId: number) => void;
  /** 지금 상세에 연 LOT — 그 줄을 파란 바탕으로 표시한다. */
  selectedLotId: number | null;
  /** 005 FR-035 — 행의 입하 LOT 번호를 누르면 그 입하 LOT 으로 거른다. 없으면 번호를 글로만 보인다. */
  onFilterInboundLot?: (ref: InboundLotRef) => void;
}

export const CurrentResults = ({
  filters,
  page,
  statusOptions,
  lotTypeOptions,
  onSortChange,
  onPageChange,
  pageSize: requestedPageSize,
  onPageSizeChange,
  onSelectLot,
  selectedLotId,
  onFilterInboundLot,
  collapse,
  onTotalChange,
}: CurrentResultsProps) => {
  /*
   * 들어오자마자 목록을 띄운다(사용자 2026-10-30) — 아직 조회 단추를 누르지 않았으면(유형이 빈 값) 「전체」 유형으로
   * 부른다. 조회 단추를 눌렀을 때와 같은 조건이다.
   */
  const query: LotFilters =
    filters.lotType === '' ? { ...filters, lotType: ALL_LOT_TYPES } : filters;
  const list = useLotStatusList(query, page, requestedPageSize);
  const summary = useLotStatusSummary(query);
  const reasons = useLotHoldReasonOptions();
  const uomCodeOf = useUomCodeOf();
  const itemNames = useItemNameSources(list.data?.rows.map((row) => row.itemId) ?? []);

  /*
   * 품목은 코드 · 이름 두 칸이다(사용자 지시 2026-11-20). 못 푼 갈래는 코드 칸에 풀이의 사유를 내고 이름 칸은 비운다.
   * 미사용 품목 표시는 이름 칸에 붙인다.
   */
  const itemCodeText = (itemId: number): string => {
    const source = itemNames.get(itemId);
    const item = source?.entries[0];

    if (item !== undefined) return item.code ?? item.label;
    if (source === undefined || source.isLoading) return t.current.itemLabel.loading;
    return source.isError ? t.current.itemLabel.failed : t.current.itemLabel.unknown;
  };
  const itemNameText = (itemId: number): string => {
    const item = itemNames.get(itemId)?.entries[0];

    if (item === undefined) return t.values.empty;
    const name = item.name ?? item.label;
    return item.isActive ? name : t.values.inactive(name);
  };
  /*
   * 열 짜임은 검사 조회·판정 대기 목록을 따른다(사용자 2026-10-30) — 찾는 값(LOT · 품목)이 앞에 넓게, 상태 · 수량 ·
   * 사유는 좁게, 일시는 맨 끝이다. 모든 열은 가운데 정렬이다(사용자 2026-10-30). 폭은 px 로 두고 사용자가 끌어 바꾼 폭 · 순서는 브라우저에
   * 남는다(useColumnWidths · useColumnOrder). 긴 값은 칸 안에서 말줄임하고 전체 값은 title 로 보인다.
   *   LOT 260 · 품목 320 · 현재 상태 88 · 보유 수량 120 · 사유 160 · 최근 상태 변경 160
   */
  const columns: Column<LotStatusRow>[] = [
    {
      key: 'lotNo',
      header: t.current.columns.lot,
      align: 'center',
      width: '260px',
      sortable: true,
      render: (row) => (
        <span className="lot-no-with-type">
          {/* LOT 유형 라벨 — 번호 왼쪽(사용자 2026-10-30). */}
          {row.lotTypeCode !== null && (
            <Chip variant="status" status="info" size="sm">
              {lotTypeOptions.find((option) => option.value === row.lotTypeCode)?.label ??
                t.values.unlisted(row.lotTypeCode)}
            </Chip>
          )}
          {/* 008 — 자재 LOT 번호(칸 구분 `|`)는 끝 칸(`0001-S1`)이 원래 LOT 과 가르는 자리라 앞을 줄이고 끝 칸을 남긴다(W-02-09 와 같다). */}
          <span
            className="lot-status-one-line"
            title={row.lotNo}
            aria-current={row.lotId === selectedLotId ? 'true' : undefined}
          >
            {row.lotNo.includes('|') ? <LotNo lotNo={row.lotNo} /> : row.lotNo}
          </span>
        </span>
      ),
    },
    {
      key: 'itemCode',
      header: t.current.columns.itemCode,
      align: 'center',
      width: '140px',
      sortable: true,
      render: (row) => <OneLine text={itemCodeText(row.itemId)} />,
    },
    {
      key: 'itemName',
      header: t.current.columns.itemName,
      align: 'center',
      width: '200px',
      render: (row) => <OneLine text={itemNameText(row.itemId)} />,
    },
    {
      key: 'lotStatusCode',
      header: t.current.columns.status,
      align: 'center',
      width: '88px',
      render: (row) => (
        <Chip variant="status" status={lotStatusTone(row.lotStatusCode)} size="sm">
          {statusLabel(statusOptions, row.lotStatusCode)}
        </Chip>
      ),
    },
    {
      key: 'onHandQty',
      header: t.current.columns.onHand,
      align: 'center',
      width: '120px',
      /*
       * 피처 018 FR-016 — 반제품 줄은 재고 잔액이 없어 이 칸이 비었다. 그 줄만 남은 수량(서버 셈)을 보인다. 칸 이름 「보유
       * 수량」은 그대로(시안 가정), 반제품이 아닌 줄의 값은 지금과 같다(SC-006).
       */
      render: (row) => {
        const qty = row.lotTypeCode === WIP_LOT_TYPE ? row.wipRemainingQty : row.onHandQty;
        return (
          <OneLine text={qty === null ? EMPTY : withUom(quantity(qty), uomCodeOf(row.uomId))} />
        );
      },
    },
    {
      key: 'latestReasonCode',
      header: t.current.columns.reason,
      align: 'center',
      width: '160px',
      render: (row) => (
        <OneLine
          text={
            row.latestReasonCode === null
              ? EMPTY
              : codeName(reasons.data?.items, row.latestReasonCode)
          }
        />
      ),
    },
    /*
     * 005 FR-035 — 입하 LOT(없으면 빈칸). 번호를 누르면 그 입하 LOT 으로 거른다 — 줄 고르기(줄 아무 곳이나 누르면 상세)와
     * 겹치지 않게 단추가 누름을 줄로 넘기지 않는다.
     */
    {
      key: 'inboundLot',
      header: t.current.columns.inboundLot,
      align: 'center',
      width: '168px',
      render: (row) => {
        const { inboundLotId, inboundLotNo } = row;
        if (inboundLotId === null || inboundLotNo === null) return '';
        if (onFilterInboundLot === undefined) return <OneLine text={inboundLotNo} />;
        return (
          <Button
            variant="text"
            size="sm"
            aria-label={t.current.filterInboundLot(inboundLotNo)}
            onClick={(event) => {
              event.stopPropagation();
              onFilterInboundLot({ inboundLotId, inboundLotNo });
            }}
          >
            {inboundLotNo}
          </Button>
        );
      },
    },
    {
      key: 'latestTransitionAt',
      header: t.current.columns.latestTransition,
      align: 'center',
      width: '160px',
      sortable: true,
      render: (row) => <OneLine text={formatDateTime(row.latestTransitionAt)} />,
    },
  ];
  const ordered = useColumnOrder('omf-mes:lot-status:columns:current:order', columns);
  /* 좌우 배치에서는 열을 줄이지 않고 표 안에서 가로로 구른다 — 검사 조회·판정 대기 목록과 같다. */
  const resizable = useColumnWidths('omf-mes:lot-status:columns:current', ordered, {
    fitContent: true,
  });
  const fit = useFitColumns(resizable.columns, { scrollX: true });

  const retry = (query: typeof list | typeof summary, label: string) => (
    <Button
      variant="outlined"
      size="sm"
      aria-label={t.actions.retryLabel(label)}
      onClick={() => void query.refetch()}
    >
      {t.actions.retry}
    </Button>
  );
  const rows = [...(list.data?.rows ?? [])];
  /*
   * 유형 「전체」로 조회하면 서버가 상태×유형별로 센다. 요약 칸은 상태별 한 칸이라 유형을 더한다
   * (사용자 지시 2026-09-19 — 유형 없이 조회). 한 유형으로 조회하면 행이 상태마다 하나라 그대로다.
   */
  const countOf = (statusCode: string): number | null => {
    const matched = summary.data?.counts.filter((count) => count.statusCode === statusCode) ?? [];
    return matched.length === 0 ? null : matched.reduce((sum, count) => sum + count.lotCount, 0);
  };
  const unknownStatusCodes = [
    ...new Set(
      (summary.data?.counts ?? [])
        .map((count) => count.statusCode)
        .filter((code) => knownLabel(statusOptions, code) === undefined),
    ),
  ];
  const summaryCells = [
    ...statusOptions.map((option) => ({
      key: option.value,
      label: option.label,
      value: countOf(option.value),
    })),
    ...unknownStatusCodes.map((code) => ({
      key: code,
      label: statusLabel(statusOptions, code),
      value: countOf(code),
    })),
  ];
  const meta = list.data?.page;
  const currentPage = meta !== undefined && meta.page > 0 ? meta.page : page;
  const pageSize = meta !== undefined && meta.size > 0 ? meta.size : requestedPageSize;
  const totalPages = Math.ceil((meta?.total ?? 0) / pageSize);
  /* 고를 수 없는 크기(20 · 50 · 100 밖)를 서버가 돌려주면 크기 칸이 비므로 고른 크기를 보인다. */
  const shownPageSize: LotPageSize =
    LOT_PAGE_SIZES.find((size) => size === pageSize) ?? requestedPageSize;
  const listTotal = meta?.total;
  useEffect(() => {
    onTotalChange(listTotal);
  }, [listTotal, onTotalChange]);
  const isBeyondLast = meta !== undefined && meta.total > 0 && currentPage > totalPages;

  return (
    <section className="pane lot-status-pane" aria-labelledby="lot-current-results-title">
      <PaneListHead
        className="lot-status-pane-head"
        title={t.current.pane}
        titleId="lot-current-results-title"
        collapse={{ ...collapse, count: listTotal }}
      >
        {/* 권한 밖 제외 안내는 제목 바로 옆, 글 길이만큼만(사용자 2026-10-30). */}
        {summary.data?.outOfScopeCount != null && summary.data.outOfScopeCount > 0 && (
          <p className="iqc-inspection-action-note lot-status-scope-note" data-tone="info">
            <Icon name="info" size={14} aria-hidden />
            {t.current.summary.outOfScope(summary.data.outOfScopeCount)}
          </p>
        )}
      </PaneListHead>
      {summary.isPending && (
        <div role="status" aria-label={t.current.summary.loading}>
          <SkeletonText lines={1} />
        </div>
      )}
      {summary.isError && (
        <AlertBanner
          variant="error"
          title={t.current.summary.failed}
          action={retry(summary, t.current.summary.pane)}
        />
      )}
      {summary.data !== undefined && (
        <>
          {/*
           * 상태별 건수는 상자 없이 한 줄로 편다 — 이름 아래 큰 숫자 · 단위(2026-10-30 시안). 집계를 못 낸 상태는
           * 「미확정」 글만 보인다.
           */}
          <div className="lot-status-summary-grid" role="group" aria-label={t.current.summary.pane}>
            {summaryCells.map((cell) => (
              <div
                key={cell.key}
                className="lot-status-stat"
                role="group"
                aria-label={cell.label}
                /* 숫자 색 — 정상 초록 · 검사 대기 노랑 · 불량 빨강(사용자 2026-10-30). */
                data-tone={lotStatusTone(cell.key)}
              >
                <span className="lot-status-stat-label">{cell.label}</span>
                <span className="lot-status-stat-value">
                  {cell.value === null ? (
                    <span className="lot-status-stat-unit">{t.current.summary.unknownCount}</span>
                  ) : (
                    <>
                      {quantity(cell.value)}
                      <span className="lot-status-stat-unit">{t.current.summary.unit}</span>
                    </>
                  )}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      <div className="lot-status-pane-head">
        {/* 「총 N건」은 표 아래 쪽 이동 줄에 둔다(사용자 2026-10-30) — 목록 제목 줄에는 「N건」(#350). */}
        <h3 className="lot-status-list-title">{t.current.list.title}</h3>
      </div>
      {list.isPending && (
        <div role="status" aria-label={t.current.list.loading}>
          <SkeletonText lines={3} />
        </div>
      )}
      {list.isFetching && list.data !== undefined && (
        <p className="field-note" role="status" aria-label={t.current.list.refreshing}>
          {t.current.list.refreshingText}
        </p>
      )}
      {list.isError && (
        <AlertBanner
          variant="error"
          title={t.current.list.failed}
          action={retry(list, t.current.list.title)}
        />
      )}
      {list.data !== undefined && (
        <>
          {/*
           * 줄 아무 곳이나 눌러 그 LOT 상세를 연다 — LOT 번호를 따로 누르는 길은 두지 않는다(사용자 2026-10-30, PQC
           * 검사 대기 목록과 같다). 고른 줄은 파란 바탕이다(`.inspection-queue-table`).
           */}
          <div
            ref={fit.ref}
            className="wide-table lot-status-table lot-status-list-table inspection-queue-table cells-start"
            style={resizable.style}
            aria-busy={list.isFetching}
            onClick={(event) => {
              const row = (event.target as Element).closest('tbody tr');
              if (row === null || row.parentElement === null) return;
              const picked = rows[Array.from(row.parentElement.children).indexOf(row)];
              if (picked !== undefined) onSelectLot(picked.lotId);
            }}
          >
            <Table
              density="compact"
              caption={t.current.pane}
              columns={fit.columns}
              rows={rows}
              getRowId={lotStatusRowKey}
              sort={toTableSort(filters.sort)}
              onSortChange={(sort) => onSortChange(toLotStatusSort(sort))}
              empty={
                <EmptyState
                  size="sm"
                  live
                  icon={<PaneEmptyIcon name="assignment" />}
                  title={
                    meta !== undefined && meta.total > 0
                      ? t.current.list.emptyPage
                      : t.current.list.empty
                  }
                  description={
                    meta !== undefined && meta.total > 0 ? undefined : t.current.list.emptyHint
                  }
                  action={
                    isBeyondLast ? (
                      <Button variant="outlined" onClick={() => onPageChange(1)}>
                        {t.current.list.firstPage}
                      </Button>
                    ) : undefined
                  }
                />
              }
            />
          </div>
        </>
      )}
      {/*
       * 표와 쪽 이동 줄 사이 오른쪽 — 마지막 갱신 + [갱신](사용자 2026-10-30 · 자리는 2026-11-23 지시). 요약과 목록을 함께
       * 다시 부른다. 「조회 기준」 자리를 이어받는다(두 시각을 나란히 두면 헷갈린다). 첫 조회 중 · 실패 때도 늘 보인다(종전과 같다).
       */}
      <div className="lot-status-refresh-foot">
        <RefreshStatus
          updatedAt={Math.max(list.dataUpdatedAt, summary.dataUpdatedAt)}
          isRefreshing={list.isFetching || summary.isFetching}
          onRefresh={() => {
            void list.refetch();
            void summary.refetch();
          }}
        />
      </div>
      {meta !== undefined && (
        <PageNav
          sizes={LOT_PAGE_SIZES}
          meta={{ page: currentPage, size: shownPageSize, total: meta.total }}
          onChangePage={onPageChange}
          onChangeSize={onPageSizeChange}
          /* 쪽 크기 선택은 작게, 처음~마지막 단추는 크게 — 화면 안 쪽 이동을 같은 크기로(사용자 2026-10-30). */
          controlSize="sm"
          buttonSize="md"
        />
      )}
    </section>
  );
};
