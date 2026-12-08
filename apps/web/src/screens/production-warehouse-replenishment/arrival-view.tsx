import { Button, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';

import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { InfoTip } from '../../patterns/info-tip';
import { Select } from '../../patterns/select';
import type { ReplenishmentArrival, ReplenishmentSettings } from './api-types';
import { hasChangedFilters } from '../../patterns/filter-more';
import { EMPTY_ARRIVAL, nextArrivalSort, type ArrivalFilters } from './filters';
import { OriginChip } from './progress-view';
import { replenishmentKeys, useArrivalList, useLocationNames } from './queries';
import { ReceiveDialog } from './receive-dialog';
import { plantMinute, qtyWithUom, productionWarehouseText, warehouseText } from './types';
import { ListEmptyRow } from '../../patterns/list-empty';
import { PageNav } from '../../patterns/page-nav';
import { LoadErrorAlert } from '../../patterns/load-error-banner';

const t = messages.productionWarehouseReplenishment;
const ta = t.arrival;

/** 서로 다른 품목 수 — 같은 품목의 LOT 여러 줄은 한 품목이다(G2 확인 3). */
export const distinctItems = (row: ReplenishmentArrival): number =>
  new Set(row.lines.map((line) => line.itemId)).size;

/** 경과 이 일수 이상이면 노랑(표시만, 알림 없음 — 시안 검토 3). */
export const ELAPSED_WARN_DAYS = 3;

export interface ArrivalViewProps {
  /** 보기 전환 단추 — 조회 상자 맨 앞에 둔다(사용자 지시 2026-12-06, 예전엔 탭 막대 오른쪽). */
  viewSwitch?: ReactNode;
  plantId: number;
  productionWarehouses: ReplenishmentSettings['warehouses'];
  filters: ArrivalFilters;
  page: number;
  onSearch: (filters: ArrivalFilters) => void;
  onReset: () => void;
  onPage: (page: number) => void;
  /** 한 쪽 건수와 고를 크기(10 · 20 · 50) — 바꾸면 첫 쪽으로 간다(품질 화면과 같다 · #360). */
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
}

/**
 * 보기 3 — 도착 대기(US2). 수령은 현장 PDA(생산창고 입고)가 원칙이라 일괄 수령은 두지 않고, 행의 하나씩 받기는 PDA 를 쓸 수 없을 때의
 * 예외로만 남긴다(사용자 결정 2026-12-08 · omf-all-around#472).
 */
export const ArrivalView = ({
  viewSwitch,
  plantId,
  productionWarehouses,
  filters,
  page,
  onSearch,
  onReset,
  onPage,
  pageSize,
  pageSizes,
  onPageSize,
}: ArrivalViewProps) => {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<ArrivalFilters>(filters);
  const [draftSource, setDraftSource] = useState(filters);
  if (JSON.stringify(draftSource) !== JSON.stringify(filters)) {
    setDraftSource(filters);
    setDraft(filters);
  }
  /* 「초기화」는 처음 값과 다를 때만 보인다(C-6). 주소가 그대로여도 고친 값은 되돌린다. */
  const isChanged = hasChangedFilters(EMPTY_ARRIVAL, draft, filters);
  const reset = (): void => {
    setDraft(EMPTY_ARRIVAL);
    onReset();
  };
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set());
  const [receiving, setReceiving] = useState<ReplenishmentArrival | null>(null);
  const list = useArrivalList(plantId, filters, page, pageSize);

  const refresh = (): void => {
    void queryClient.invalidateQueries({ queryKey: replenishmentKeys.all });
  };

  const rows = list.data?.items ?? [];
  const locationNames = useLocationNames(
    rows.map((row) => ({ id: row.destinationLocationId, code: row.destinationLocationCode })),
  );
  /* 조회 줄 — 칸 위에 이름(출고 요청 현황 · W/O 진행현황과 같은 모양, 사용자 지시 2026-12-04). */
  const filterBar = (
    <section
      className="pane replenishment-filters filter-field-surface"
      aria-label={ta.filters.label}
    >
      <div className="filter-bar replenishment-filter-row">
        {viewSwitch}
        <FilterField label={ta.filters.productionWarehouse} className="filter-field-place">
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
        <DateRangeFields
          clearable
          className="filter-field-sm"
          placeholder={t.common.datePlaceholder}
          startLabel={ta.filters.periodFrom}
          endLabel={ta.filters.periodTo}
          from={draft.from}
          to={draft.to}
          onChange={(from, to) => setDraft({ ...draft, from, to })}
        />
        <div className="filter-actions replenishment-filter-buttons">
          {/* 어떤 출고가 이 목록에 오는지는 조회 단추 앞 ⓘ 로 둔다(관리웹 정리 시안 A). */}
          <InfoTip text={ta.lead} />
          <Button
            onClick={() => {
              refresh();
              onSearch(draft);
            }}
          >
            {t.common.search}
          </Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.common.reset}
            </Button>
          )}
        </div>
      </div>
    </section>
  );

  const itemCell = (row: ReplenishmentArrival): ReactNode => {
    const [only] = row.lines;
    if (row.lines.length === 1 && only !== undefined) {
      return (
        <>
          <span className="replenishment-code">{only.itemCode}</span>{' '}
          {`${only.itemName}, ${only.lotNo}`}
        </>
      );
    }
    const open = expanded.has(row.goodsIssueId);
    return (
      <>
        <Button
          variant="text"
          size="sm"
          aria-expanded={open}
          aria-label={ta.expand(row.goodsIssueNo)}
          onClick={(event) => {
            event.stopPropagation();
            setExpanded((prev) => {
              const next = new Set(prev);
              if (next.has(row.goodsIssueId)) next.delete(row.goodsIssueId);
              else next.add(row.goodsIssueId);
              return next;
            });
          }}
        >
          {distinctItems(row) === 1 && only !== undefined
            ? ta.lotCount(`${only.itemCode} ${only.itemName}`, row.lines.length)
            : ta.itemCount(distinctItems(row))}
        </Button>
        {open && (
          <ul className="replenishment-result-list">
            {row.lines.map((line) => (
              <li key={line.goodsIssueLineId}>
                {`${line.itemCode} ${line.itemName}, ${line.lotNo}, ${qtyWithUom(line.issueQty, line.uomCode)}`}
              </li>
            ))}
          </ul>
        )}
      </>
    );
  };

  const body = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;

    const total = list.data.page.total;
    return (
      <>
        <div className="replenishment-table-scroll replenishment-box">
          {/* 머리 · 품목/LOT 은 한 줄로(사용자 지시 2026-12-08 · #472). 글자 칸 본문은 전 화면 규칙대로 왼쪽. */}
          <table className="replenishment-table" aria-label={ta.listLabel}>
            <thead>
              <tr>
                <th scope="col">{ta.columns.goodsIssueNo}</th>
                <th scope="col">{ta.columns.requestNo}</th>
                <th scope="col">{ta.columns.origin}</th>
                <th scope="col">{ta.columns.productionWarehouse}</th>
                <th scope="col">{ta.columns.destination}</th>
                <th scope="col">{ta.columns.itemLot}</th>
                <th scope="col" className="is-number">
                  {ta.columns.qty}
                </th>
                <th
                  scope="col"
                  aria-sort={
                    filters.sort === 'desc'
                      ? 'descending'
                      : filters.sort === 'asc'
                        ? 'ascending'
                        : 'none'
                  }
                >
                  <button
                    type="button"
                    className="replenishment-sort"
                    aria-label={
                      filters.sort === ''
                        ? ta.sort.toDesc
                        : filters.sort === 'desc'
                          ? ta.sort.toAsc
                          : ta.sort.toNone
                    }
                    onClick={() => onSearch({ ...filters, sort: nextArrivalSort(filters.sort) })}
                  >
                    {ta.columns.issuedAt}
                    {/* 공용 표(DS Table) 정렬 표시와 같은 세모 — 정렬 없음은 흐리게, 최신순은 뒤집는다. */}
                    <svg
                      className={`replenishment-sort-icon${filters.sort === '' ? ' is-idle' : filters.sort === 'desc' ? ' is-desc' : ''}`}
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <path d="M12 5l6 7H6l6-7z" />
                    </svg>
                  </button>
                </th>
                <th scope="col">{ta.columns.elapsed}</th>
                <th scope="col">{ta.columns.action}</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? <ListEmptyRow colSpan={10} title={ta.empty} /> : null}
              {rows.map((row) => {
                const [only] = row.lines;
                const late = row.elapsedDays >= ELAPSED_WARN_DAYS;
                return (
                  /* 수령 창은 [수령 처리] 단추로만 연다 — 행 누르기와 겹치지 않게(사용자 지시 2026-12-08 · #472). */
                  <tr key={row.goodsIssueId}>
                    <td className="replenishment-code">{row.goodsIssueNo}</td>
                    <td className="replenishment-code">{row.issueRequestNo}</td>
                    <td data-align="center">
                      <OriginChip origin={row.replenishmentOriginCode} />
                    </td>
                    <td>
                      {productionWarehouseText(
                        productionWarehouses,
                        row.productionWarehouseId,
                        row.productionWarehouseName,
                      )}
                    </td>
                    <td>
                      {locationNames.get(row.destinationLocationId) ?? row.destinationLocationCode}
                    </td>
                    <td>{itemCell(row)}</td>
                    <td data-align="center">
                      {/* 한 품목(여러 LOT 포함)이면 출고 수량 합, 여러 품목이면 단위가 갈려 더하지 않는다. */}
                      {distinctItems(row) === 1 && only !== undefined
                        ? qtyWithUom(
                            row.lines.reduce((sum, line) => sum + line.issueQty, 0),
                            only.uomCode,
                          )
                        : t.common.none}
                    </td>
                    <td data-align="center">{plantMinute(row.issuedAt)}</td>
                    <td data-align="center" className={late ? 'replenishment-late' : undefined}>
                      {ta.elapsed(row.elapsedDays)}
                    </td>
                    <td data-align="center">
                      <Button variant="outlined" size="sm" onClick={() => setReceiving(row)}>
                        {ta.receiveOne}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {rows.length === 0 ? null : (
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
      <section className="pane list-only-pane replenishment-arrival-list" aria-label={ta.listLabel}>
        <div className="po-board-list-head">
          <h2 className="pane-title">{ta.listLabel}</h2>
          {list.data !== undefined && !list.isError && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(list.data.page.total)}
            </span>
          )}
          {/* 수령은 현장 PDA 가 원칙 · 수령은 도착만 기록한다 — 목록 위 안내 줄을 ⓘ 말풍선으로 합쳤다(#472 사용자 지시). */}
          <InfoTip text={`${ta.pdaNote}\n${ta.footNote}`} />
        </div>
        {body()}
      </section>
      {receiving !== null && (
        <ReceiveDialog
          arrival={receiving}
          onClose={() => setReceiving(null)}
          onStale={() => {
            setReceiving(null);
            refresh();
          }}
        />
      )}
    </>
  );
};
