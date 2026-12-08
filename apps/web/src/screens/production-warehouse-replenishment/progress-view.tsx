import { Button, Chip, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { CheckFilter, RadioFilter } from '../../patterns/check-filter';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import type { ReplenishmentOriginCode, ReplenishmentSettings } from './api-types';
import { hasChangedFilters } from '../../patterns/filter-more';
import { DetailPanel } from './detail-panel';
import { EMPTY_PROGRESS, type ProgressFilters } from './filters';
import { replenishmentKeys, useProgressList } from './queries';
import { RunTable } from './run-table';
import { ListEmptyRow } from '../../patterns/list-empty';
import { PageNav } from '../../patterns/page-nav';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import {
  FILTER_STATUSES,
  formatQty,
  plantMinute,
  qtyWithUom,
  STATUS_TONE,
  statusLabel,
  type ReplenishmentRequestView,
  type ReplenishmentStatus,
  productionWarehouseText,
  warehouseText,
} from './types';

const t = messages.productionWarehouseReplenishment;
const tp = t.progress;

const ORIGINS: readonly ReplenishmentOriginCode[] = ['DIRECT', 'AUTO'];

export interface ProgressViewProps {
  /** 보기 전환 단추 — 조회 상자 맨 앞에 둔다(사용자 지시 2026-12-06, 예전엔 탭 막대 오른쪽). */
  viewSwitch?: ReactNode;
  plantId: number;
  productionWarehouses: ReplenishmentSettings['warehouses'];
  /** 아래 「자동 보충 실행」 표(실행 시각 · 마지막 실행). */
  settings: ReplenishmentSettings;
  filters: ProgressFilters;
  page: number;
  selectedId: number | null;
  onSearch: (filters: ProgressFilters) => void;
  onReset: () => void;
  onPage: (page: number) => void;
  /** 한 쪽 건수와 고를 크기(10 · 20 · 50) — 바꾸면 첫 쪽으로 간다(품질 화면과 같다 · #360). */
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
  onSelect: (id: number | null) => void;
}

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

/**
 * 요청 · 출고 · 마감 칸 — 한 품목이면 서버 `qtySummary` 수량, 두 품목 이상이면 「N품목」 · 출고 「일부/전량」 · 마감 「—」
 * (계약 §1, 확정 시안 MIR-261104-0005).
 */
export const qtyCells = (request: ReplenishmentRequestView): [string, string, string] => {
  const none = t.common.none;
  if (request.qty !== null) {
    const { requestedQty, issuedQty, closedQty, uomCode } = request.qty;
    return [
      qtyWithUom(requestedQty, uomCode),
      formatQty(issuedQty),
      closedQty > 0 ? formatQty(closedQty) : none,
    ];
  }
  const issued =
    request.status === 'DONE'
      ? tp.issuedFull
      : request.status === 'IN_PROGRESS' || request.status === 'CLOSED'
        ? tp.issuedPartial
        : none;
  return [tp.itemCount(request.lineCount), issued, none];
};

/** 보기 2 — 진행(US3). 조건 카드 + 표 + 오른쪽 상세 덮개(W-02-11 본보기). */
export const ProgressView = ({
  viewSwitch,
  plantId,
  productionWarehouses,
  settings,
  filters,
  page,
  selectedId,
  onSearch,
  onReset,
  onPage,
  pageSize,
  pageSizes,
  onPageSize,
  onSelect,
}: ProgressViewProps) => {
  const [draft, setDraft] = useState<ProgressFilters>(filters);
  const [source, setSource] = useState(filters);
  /* 주소가 바뀌면(뒤로가기 · 초기화) 조건 줄을 주소 값으로 다시 세운다 — 렌더 중 갱신. */
  if (JSON.stringify(source) !== JSON.stringify(filters)) {
    setSource(filters);
    setDraft(filters);
  }
  const list = useProgressList(plantId, filters, page, true, pageSize);
  const queryClient = useQueryClient();
  /* [조회]는 조건이 같아도 목록 · 열린 상세 · 머리 숫자를 새로 받는다(G1 확인 4). */
  const search = (next: ProgressFilters): void => {
    void queryClient.invalidateQueries({ queryKey: replenishmentKeys.all });
    onSearch(next);
  };

  /* 「초기화」는 처음 값과 다를 때만 보인다(C-6). 주소가 그대로여도 고친 값은 되돌린다. */
  const isChanged = hasChangedFilters(EMPTY_PROGRESS, draft, filters);
  const reset = (): void => {
    setDraft(EMPTY_PROGRESS);
    onReset();
  };

  /*
   * 조회 줄 — 출고 요청 현황 · W/O 진행현황과 같은 모양(사용자 지시 2026-12-04 「compact 하게」): 칸 위에 이름, 폭이 정해진
   * 칸 한 줄, 줄 오른쪽 끝에 [조회] [초기화]. 구분 · 상태는 표 바로 위 한 줄(누르면 바로 조회).
   */
  const filterBar = (
    <section
      className="pane replenishment-filters filter-field-surface"
      aria-label={tp.filters.label}
    >
      <div className="filter-bar replenishment-filter-row">
        {viewSwitch}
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
        <div className="filter-actions replenishment-filter-buttons">
          <Button onClick={() => search(draft)}>{t.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.common.reset}
            </Button>
          )}
        </div>
      </div>
    </section>
  );

  const checkRow = (
    <div className="check-filter-row">
      <RadioFilter
        label={tp.filters.origin}
        allLabel={t.common.all}
        options={ORIGINS.map((origin) => ({ value: origin, label: t.origin[origin] }))}
        value={filters.origin}
        onChange={(origin) => onSearch({ ...filters, origin })}
      />
      <CheckFilter
        label={tp.filters.status}
        allLabel={t.common.all}
        options={FILTER_STATUSES.map((status) => ({ value: status, label: t.status[status] }))}
        selected={filters.statuses}
        onChange={(statuses) => onSearch({ ...filters, statuses })}
      />
    </div>
  );

  const body = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;

    const total = list.data.page.total;
    return (
      <>
        <div className="replenishment-table-scroll replenishment-box" {...rowPickHandlers}>
          <table className="replenishment-table is-sticky-first" aria-label={tp.listLabel}>
            <thead>
              <tr>
                <th scope="col">{tp.columns.requestNo}</th>
                <th scope="col">{tp.columns.origin}</th>
                <th scope="col">{tp.columns.productionWarehouse}</th>
                <th scope="col">{tp.columns.source}</th>
                <th scope="col" className="is-number">
                  {tp.columns.lineCount}
                </th>
                <th scope="col" className="is-number">
                  {tp.columns.requested}
                </th>
                <th scope="col" className="is-number">
                  {tp.columns.issued}
                </th>
                <th scope="col" className="is-number">
                  {tp.columns.closed}
                </th>
                <th scope="col" className="is-number">
                  {tp.columns.shortage}
                </th>
                <th scope="col">{tp.columns.receipt}</th>
                <th scope="col">{tp.columns.status}</th>
                <th scope="col">{tp.columns.requestedAt}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.length === 0 ? <ListEmptyRow colSpan={12} title={tp.empty} /> : null}
              {list.data.items.map((request) => (
                <tr key={request.id} aria-selected={request.id === selectedId}>
                  <td>
                    <button
                      type="button"
                      className={`link-cell ${ROW_PICK_CLASS}`}
                      aria-current={request.id === selectedId ? 'true' : undefined}
                      onClick={() => onSelect(request.id)}
                    >
                      {request.no}
                    </button>
                  </td>
                  <td data-align="center">
                    <OriginChip origin={request.origin} />
                  </td>
                  <td>
                    {productionWarehouseText(
                      productionWarehouses,
                      request.productionWarehouseId,
                      request.productionWarehouseName,
                    )}
                  </td>
                  <td>{request.sourceWarehouseName}</td>
                  <td data-align="center">{String(request.lineCount)}</td>
                  {qtyCells(request).map((text, index) => (
                    <td key={String(index)} data-align="center">
                      {text}
                    </td>
                  ))}
                  <td data-align="center">
                    {request.shortage > 0 ? formatQty(request.shortage) : t.common.none}
                  </td>
                  <td data-align="center">
                    {request.receipt === null || request.receipt.issuedCount === 0
                      ? t.common.none
                      : tp.receipt(request.receipt.receivedCount, request.receipt.issuedCount)}
                  </td>
                  <td data-align="center">
                    <StatusChips request={request} />
                  </td>
                  <td data-align="center">{plantMinute(request.requestedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {list.data.items.length === 0 ? null : (
          <>
            {/* 쪽 이동은 공용 줄 — 「총 N건 · N건 ▾」 + [처음] [이전] n / m [다음] [마지막](품질 화면과 같다 · #360). */}
            <PageNav
              meta={{ page, size: pageSize, total }}
              sizes={pageSizes}
              buttonSize="md"
              onChangePage={onPage}
              onChangeSize={onPageSize}
            />
          </>
        )}
      </>
    );
  };

  return (
    <>
      {filterBar}
      {/* 목록 상자 — 맨 위 「이름 · 건수」 제목 줄. 입고 관리 목록과 같은 짜임(사용자 지시 2026-12-06). */}
      <section className="pane list-only-pane" aria-label={tp.listLabel}>
        <div className="po-board-list-head">
          <h2 className="pane-title">{tp.listLabel}</h2>
          {list.data !== undefined && !list.isError && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(list.data.page.total)}
            </span>
          )}
        </div>
        {checkRow}
        {body()}
      </section>
      <RunTable plantId={plantId} settings={settings} />
      {selectedId !== null && (
        <DetailPanel
          requestId={selectedId}
          productionWarehouses={productionWarehouses}
          onClose={() => onSelect(null)}
        />
      )}
    </>
  );
};
