import { Button, Checkbox, Chip, type Column, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { BoardTable } from '../../patterns/board-table';
import { CheckFilter, RadioFilter } from '../../patterns/check-filter';
import { CutHint } from '../../patterns/cut-hint';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { hasChangedFilters } from '../../patterns/filter-more';
import { InfoTip } from '../../patterns/info-tip';
import { ItemSelect } from '../../patterns/item-select';
import { ListEmpty } from '../../patterns/list-empty';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PageNav } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import type { ReplenishmentOriginCode, ReplenishmentSettings } from './api-types';
import { EMPTY_REQUEST_FILTERS, type RequestFilters } from './filters';
import { replenishmentKeys, useRequestList } from './queries';
import {
  FILTER_STATUSES,
  plantMinute,
  productionWarehouseText,
  STATUS_TONE,
  statusLabel,
  warehouseText,
  type ReplenishmentRequestView,
} from './types';

const t = messages.productionWarehouseReplenishment;
const tp = t.progress;

const ORIGINS: readonly ReplenishmentOriginCode[] = ['DIRECT', 'AUTO'];

/** 구분 칩 「직접」「자동」 — 회색 작은 칩(screens/W-02-12.md 「상태 표시」). */
export const OriginChip = ({ origin }: { origin: string | null }) =>
  origin === null ? null : (
    <Chip size="sm" status="idle">
      {(t.origin as Record<string, string>)[origin] ?? origin}
    </Chip>
  );

export const StatusChips = ({ request }: { request: ReplenishmentRequestView }) => (
  <span className="replenishment-chips">
    <Chip size="sm" status={STATUS_TONE[request.status]}>
      {statusLabel(request)}
    </Chip>
    {request.releaseFailed && (
      <Chip size="sm" status="error">
        {t.releaseFailed}
      </Chip>
    )}
  </span>
);

/** 수령 칸 — 받은 출고 / 나간 출고. 나간 출고가 없으면 「—」. */
export const receiptText = (request: ReplenishmentRequestView): string =>
  request.receipt === null || request.receipt.issuedCount === 0
    ? t.common.none
    : tp.receipt(request.receipt.receivedCount, request.receipt.issuedCount);

/* ───────────────────────── 위 조회 상자 ───────────────────────── */

export interface RequestFilterBarProps {
  productionWarehouses: ReplenishmentSettings['warehouses'];
  filters: RequestFilters;
  onSearch: (filters: RequestFilters) => void;
}

/**
 * 조회 상자 — 첫 줄은 생산 창고 · 품목 · 요청 기간 · [조회](칸 위 이름, 출고 요청 현황과 같은 모양), 둘째 줄은 구분 · 상태 ·
 * 「도착 대기만」(누르면 바로 조회). 도착 대기만은 옛 도착 대기 보기를 대신한다(사용자 결정 2026-12-09).
 */
export const RequestFilterBar = ({
  productionWarehouses,
  filters,
  onSearch,
}: RequestFilterBarProps) => {
  const [draft, setDraft] = useState<RequestFilters>(filters);
  const [source, setSource] = useState(filters);
  /* 주소가 바뀌면(뒤로가기 · 초기화) 조건 줄을 주소 값으로 다시 세운다 — 렌더 중 갱신. */
  if (JSON.stringify(source) !== JSON.stringify(filters)) {
    setSource(filters);
    setDraft(filters);
  }
  const queryClient = useQueryClient();
  /* [조회]는 조건이 같아도 목록 · 열린 상세를 새로 받는다(G1 확인 4). */
  const search = (next: RequestFilters): void => {
    void queryClient.invalidateQueries({ queryKey: replenishmentKeys.all });
    onSearch(next);
  };
  /* 「초기화」는 처음 값과 다를 때만 보인다(C-6). 주소가 그대로여도 고친 값은 되돌린다. */
  const isChanged = hasChangedFilters(EMPTY_REQUEST_FILTERS, draft, filters);

  return (
    <div className="replenishment-request-filter">
      <div className="filter-bar replenishment-filter-row">
        <FilterField label={tp.filters.productionWarehouse} className="filter-field-place">
          {(id) => (
            <Select
              id={id}
              value={draft.warehouse}
              options={[
                { value: '', label: t.common.all },
                ...productionWarehouses.map((row) => ({
                  value: String(row.warehouseId),
                  label: warehouseText(row.warehouseCode, row.warehouseName),
                })),
              ]}
              onChange={(value) => setDraft({ ...draft, warehouse: value })}
            />
          )}
        </FilterField>
        <FilterField label={tp.filters.item} className="filter-field-lg">
          {(id) => (
            <ItemSelect
              id={id}
              aria-label={tp.filters.item}
              placeholder={t.common.all}
              includeInactive
              value={draft.item === '' ? null : draft.item}
              onChange={(value) => setDraft({ ...draft, item: value })}
            />
          )}
        </FilterField>
        <DateRangeFields
          clearable
          className="filter-field-sm"
          placeholder={t.common.datePlaceholder}
          startLabel={tp.filters.periodFrom}
          endLabel={tp.filters.periodTo}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft({ ...draft, from, to })}
        />
        <div className="field-cell field-cell-unlabeled">
          <div className="filter-actions">
            <Button onClick={() => search(draft)}>{t.common.search}</Button>
            {isChanged && (
              <Button
                variant="outlined"
                onClick={() => {
                  setDraft(EMPTY_REQUEST_FILTERS);
                  search(EMPTY_REQUEST_FILTERS);
                }}
              >
                {t.common.reset}
              </Button>
            )}
          </div>
        </div>
      </div>
      <div className="check-filter-row">
        <RadioFilter
          label={tp.filters.origin}
          allLabel={t.common.all}
          options={ORIGINS.map((origin) => ({ value: origin, label: t.origin[origin] }))}
          value={filters.origin}
          onChange={(origin) => search({ ...filters, origin })}
        />
        <CheckFilter
          label={tp.filters.status}
          allLabel={t.common.all}
          options={FILTER_STATUSES.map((status) => ({ value: status, label: t.status[status] }))}
          selected={filters.statuses}
          onChange={(statuses) => search({ ...filters, statuses })}
        />
        <div className="check-filter replenishment-unreceived-check">
          <Checkbox
            checked={filters.unreceived}
            onChange={(event) => search({ ...filters, unreceived: event.target.checked })}
          >
            {tp.filters.unreceived}
          </Checkbox>
          {/* 수령은 현장 PDA 가 원칙 · 수령은 도착만 기록한다(옛 도착 대기 보기의 ⓘ). */}
          <InfoTip text={`${t.arrival.pdaNote}\n${t.arrival.footNote}`} />
        </div>
      </div>
    </div>
  );
};

/* ───────────────────────── 왼쪽 요청 목록 ───────────────────────── */

export interface RequestListProps {
  plantId: number;
  productionWarehouses: ReplenishmentSettings['warehouses'];
  filters: RequestFilters;
  page: number;
  onPage: (page: number) => void;
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
  selectedId: number | null;
  onPick: (id: number) => void;
  onUnpick: () => void;
}

/**
 * 창고 보충 요청 목록 — 요청번호 · 구분 · 생산 창고 · 품목 수 · 수령 · 상태 · 요청일. 수량(요청 · 출고 · 마감 · 부족)과 출고
 * 창고는 오른쪽 상세에서 본다. 줄을 누르면 상세, 고른 줄을 다시 누르면 풀린다.
 */
export const RequestList = ({
  plantId,
  productionWarehouses,
  filters,
  page,
  onPage,
  pageSize,
  pageSizes,
  onPageSize,
  selectedId,
  onPick,
  onUnpick,
}: RequestListProps) => {
  const list = useRequestList(plantId, filters, page, true, pageSize);

  if (list.isError) {
    return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
  }
  if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;

  const columns: Column<ReplenishmentRequestView>[] = [
    { key: 'no', header: tp.columns.requestNo, width: '150px', render: (row) => row.no },
    {
      key: 'origin',
      header: tp.columns.origin,
      width: '72px',
      align: 'center',
      render: (row) => <OriginChip origin={row.origin} />,
    },
    {
      key: 'warehouse',
      header: tp.columns.productionWarehouse,
      render: (row) => {
        const text = productionWarehouseText(
          productionWarehouses,
          row.productionWarehouseId,
          row.productionWarehouseName,
        );
        return (
          <CutHint className="cut-hint-text" text={text}>
            {text}
          </CutHint>
        );
      },
    },
    {
      key: 'lines',
      header: tp.columns.lineCount,
      width: '80px',
      align: 'end',
      render: (row) => tp.itemCount(row.lineCount),
    },
    {
      key: 'receipt',
      header: tp.columns.receipt,
      width: '64px',
      align: 'center',
      render: (row) => receiptText(row),
    },
    {
      key: 'status',
      header: tp.columns.status,
      width: '120px',
      align: 'center',
      render: (row) => <StatusChips request={row} />,
    },
    {
      key: 'requestedAt',
      header: tp.columns.requestedAt,
      width: '104px',
      align: 'center',
      render: (row) => plantMinute(row.requestedAt),
    },
  ];

  const total = list.data.page.total;
  return (
    <>
      <BoardTable
        label={tp.listLabel}
        className="replenishment-request-board"
        widthKey="omf-mes:replenishment:columns:requests"
        columns={columns}
        rows={list.data.items}
        getRowId={(row) => String(row.id)}
        empty={<ListEmpty title={filters.unreceived ? tp.emptyUnreceived : tp.empty} />}
        pick={{
          columnKey: 'no',
          label: (row) => tp.pickLabel(row.no),
          currentId: selectedId === null ? null : String(selectedId),
          onPick: (row) => onPick(row.id),
          onUnpick,
        }}
      />
      {list.data.items.length === 0 ? null : (
        /* 쪽 이동은 공용 줄 — 「총 N건 · N건 ▾」 + [처음] [이전] n / m [다음] [마지막](품질 화면과 같다 · #360). */
        <PageNav
          meta={{ page, size: pageSize, total }}
          sizes={pageSizes}
          buttonSize="md"
          onChangePage={onPage}
          onChangeSize={onPageSize}
        />
      )}
    </>
  );
};

/** 목록 제목 줄 건수 — 조회 전 · 실패면 비운다. */
export const useRequestCount = (
  plantId: number | null,
  filters: RequestFilters,
  page: number,
  pageSize: number,
): number | undefined => {
  const list = useRequestList(plantId, filters, page, true, pageSize);
  return list.isError ? undefined : list.data?.page.total;
};
