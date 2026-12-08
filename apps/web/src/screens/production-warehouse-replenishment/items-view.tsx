import { Button, Checkbox, Chip, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode } from 'react';

import { FilterField } from '../../patterns/filter-field';
import { hasChangedFilters } from '../../patterns/filter-more';
import { ItemSelect } from '../../patterns/item-select';
import { Select } from '../../patterns/select';
import type { ReplenishmentItem, ReplenishmentSettings } from './api-types';
import type { ItemFilters } from './filters';
import { EMPTY_ITEMS } from './filters';
import { ItemDialog } from './items-dialog';
import { sourceOptions, useItemList, useWarehouses } from './queries';
import { RunTimePanel } from './run-time-panel';
import { STATUS_TONE, formatQty, warehouseText } from './types';
import { ListEmptyRow } from '../../patterns/list-empty';
import { PageNav } from '../../patterns/page-nav';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { ListAddButton } from '../../patterns/po-board';

const t = messages.productionWarehouseReplenishment;
const ti = t.items;

export interface ItemsViewProps {
  /** 보기 전환 단추 — 조회 상자 맨 앞에 둔다(사용자 지시 2026-12-06, 예전엔 탭 막대 오른쪽). */
  viewSwitch?: ReactNode;
  plantId: number;
  settings: ReplenishmentSettings;
  filters: ItemFilters;
  page: number;
  onSearch: (filters: ItemFilters) => void;
  onReset: () => void;
  onPage: (page: number) => void;
  /** 한 쪽 건수와 고를 크기(10 · 20 · 50) — 바꾸면 첫 쪽으로 간다(품질 화면과 같다 · #360). */
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
}

/**
 * 상태 칩 — 보충 필요(진행 중 보충이 있으면 함께), 보충 불필요. 보충 필요는 오류가 아니라 할 일이라 주의색,
 * 보충 불필요는 회색(사용자 지시 2026-12-08 · #472). 판단 조건(`belowPoint`)은 서버 그대로.
 */
const StatusChip = ({ row }: { row: ReplenishmentItem }) =>
  row.belowPoint ? (
    <span className="replenishment-chips">
      <Chip size="sm" status="warning">
        {ti.below}
      </Chip>
      {row.inProgressQty > 0 && (
        <Chip size="sm" status={STATUS_TONE.IN_PROGRESS}>
          {t.status.IN_PROGRESS}
        </Chip>
      )}
    </span>
  ) : (
    <Chip size="sm" status="idle">
      {ti.above}
    </Chip>
  );

/** 보기 4 — 관리 품목과 자동 보충 시각(US4). */
export const ItemsView = ({
  viewSwitch,
  plantId,
  settings,
  filters,
  page,
  onSearch,
  onReset,
  onPage,
  pageSize,
  pageSizes,
  onPageSize,
}: ItemsViewProps) => {
  const [draft, setDraft] = useState<ItemFilters>(filters);
  const [draftSource, setDraftSource] = useState(filters);
  if (JSON.stringify(draftSource) !== JSON.stringify(filters)) {
    setDraftSource(filters);
    setDraft(filters);
  }
  /* 「초기화」는 처음 값과 다를 때만 보인다(C-6). 주소가 그대로여도 고친 값은 되돌린다. */
  const isChanged = hasChangedFilters(EMPTY_ITEMS, draft, filters);
  const reset = (): void => {
    setDraft(EMPTY_ITEMS);
    onReset();
  };
  /** 열린 창 — `null` 은 닫힘, `'new'` 는 추가. */
  const [editing, setEditing] = useState<ReplenishmentItem | 'new' | null>(null);
  const list = useItemList(plantId, filters, page, true, pageSize);
  const warehouses = useWarehouses(plantId);

  /* 조회 줄 — 칸 위에 이름(출고 요청 현황 · W/O 진행현황과 같은 모양, 사용자 지시 2026-12-04). [관리 품목 추가]는 줄 오른쪽 끝. */
  const filterBar = (
    <section
      className="pane replenishment-filters filter-field-surface"
      aria-label={ti.filters.label}
    >
      <div className="filter-bar replenishment-filter-row">
        {viewSwitch}
        <FilterField label={ti.filters.productionWarehouse} className="filter-field-place">
          {(id) => (
            <Select
              id={id}
              value={draft.warehouse}
              options={[
                { value: '', label: t.common.all },
                ...settings.warehouses.map((row) => ({
                  value: String(row.warehouseId),
                  label: warehouseText(row.warehouseCode, row.warehouseName),
                })),
              ]}
              onChange={(value) => setDraft({ ...draft, warehouse: value })}
            />
          )}
        </FilterField>
        <FilterField label={ti.filters.item} className="filter-field-lg">
          {(id) => (
            <ItemSelect
              id={id}
              aria-label={ti.filters.item}
              placeholder={t.common.all}
              includeInactive
              value={draft.item === '' ? null : draft.item}
              onChange={(value) => setDraft({ ...draft, item: value })}
            />
          )}
        </FilterField>
        <FilterField label={ti.filters.source} className="filter-field-place">
          {(id) => (
            <Select
              id={id}
              value={draft.source}
              options={[
                { value: '', label: t.common.all },
                ...sourceOptions(warehouses.data ?? [], ''),
              ]}
              onChange={(value) => setDraft({ ...draft, source: value })}
            />
          )}
        </FilterField>
        <div className="replenishment-filter-check">
          <Checkbox
            checked={draft.belowOnly}
            onChange={(event) => onSearch({ ...draft, belowOnly: event.target.checked })}
          >
            {ti.filters.belowOnly}
          </Checkbox>
        </div>
        <div className="filter-actions replenishment-filter-buttons">
          <Button onClick={() => onSearch(draft)}>{t.common.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.common.reset}
            </Button>
          )}
        </div>
      </div>
    </section>
  );

  const body = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;
    const filtered = JSON.stringify(filters) !== JSON.stringify(EMPTY_ITEMS);
    const total = list.data.page.total;
    return (
      <>
        <div className="replenishment-table-scroll replenishment-box">
          {/*
           * 2단 머리 — 품목 정보 · 보충 기준 · 출고 정보 · 생산 창고 재고 현황(사용자 지시 2026-12-08 · #472). 재고 수량 넷은
           * 모두 생산 창고 기준이다. 폭은 고정 비율, 긴 이름은 한 줄 말줄임(전체는 마우스를 올리면 보인다).
           */}
          <table
            className="replenishment-table is-wrap-head replenishment-items-table"
            aria-label={ti.listLabel}
          >
            <colgroup>
              <col style={{ width: '13%' }} />
              <col style={{ width: '9%' }} />
              <col style={{ width: '11%' }} />
              <col style={{ width: '7%' }} />
              <col style={{ width: '7%' }} />
              <col style={{ width: '5%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '6%' }} />
              <col style={{ width: '8%' }} />
              {/* [수정] 단추가 폭 1440 에서도 칸 안에 들게 처리 칸은 고정 폭(omf-all-around#483). */}
              <col style={{ width: '5.5rem' }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="colgroup" colSpan={3}>
                  {ti.groups.item}
                </th>
                <th scope="colgroup" colSpan={3}>
                  {ti.groups.basis}
                </th>
                <th scope="colgroup">{ti.groups.source}</th>
                <th scope="colgroup" colSpan={4}>
                  {ti.groups.stock}
                </th>
                <th scope="col" rowSpan={2}>
                  {ti.columns.status}
                </th>
                <th scope="col" rowSpan={2}>
                  {ti.columns.action}
                </th>
              </tr>
              <tr>
                <th scope="col">{ti.columns.productionWarehouse}</th>
                <th scope="col">{ti.columns.itemCode}</th>
                <th scope="col">{ti.columns.itemName}</th>
                <th scope="col">{ti.columns.point}</th>
                <th scope="col">{ti.columns.target}</th>
                <th scope="col">{ti.columns.uom}</th>
                <th scope="col">{ti.columns.source}</th>
                <th scope="col">{ti.columns.available}</th>
                <th scope="col">{ti.columns.planned}</th>
                <th scope="col">{ti.columns.usable}</th>
                <th scope="col">{ti.columns.inProgress}</th>
              </tr>
            </thead>
            <tbody>
              {list.data.items.length === 0 ? (
                <ListEmptyRow
                  colSpan={13}
                  title={filtered ? ti.emptyFiltered : ti.empty}
                  description={filtered ? messages.common.listEmptyHint : ti.emptyHint}
                />
              ) : null}
              {list.data.items.map((row) => (
                /* 수정 창은 줄 끝 [수정] 단추로만 연다 — 행 누르기 · 품목코드 링크와 겹치지 않게(사용자 지시 2026-12-08 · #472). */
                <tr key={row.replenishmentItemId}>
                  <td
                    className="is-ellipsis"
                    title={warehouseText(row.productionWarehouseCode, row.productionWarehouseName)}
                  >
                    {warehouseText(row.productionWarehouseCode, row.productionWarehouseName)}
                  </td>
                  <td className="replenishment-code">{row.itemCode}</td>
                  <td className="is-ellipsis" title={row.itemName}>
                    {row.itemName}
                  </td>
                  <td data-align="center">{formatQty(row.reorderPointQty)}</td>
                  <td data-align="center">{formatQty(row.targetQty)}</td>
                  <td data-align="center">{row.uomCode}</td>
                  <td
                    className="is-ellipsis"
                    title={`${row.sourceWarehouseCode} ${row.sourceWarehouseName}`}
                  >{`${row.sourceWarehouseCode} ${row.sourceWarehouseName}`}</td>
                  <td data-align="center">{formatQty(row.availableQty)}</td>
                  <td data-align="center">{formatQty(row.plannedQty)}</td>
                  <td data-align="center">{formatQty(row.usableQty)}</td>
                  <td data-align="center">
                    {row.inProgressQty > 0 ? formatQty(row.inProgressQty) : t.common.none}
                  </td>
                  <td data-align="center">
                    <StatusChip row={row} />
                  </td>
                  <td data-align="center" className="replenishment-action-cell">
                    <Button
                      variant="outlined"
                      size="sm"
                      className="replenishment-edit-button"
                      leadingIcon={<Icon name="edit" size={14} aria-hidden />}
                      aria-label={ti.editLabel(row.itemCode)}
                      onClick={() => setEditing(row)}
                    >
                      {ti.edit}
                    </Button>
                  </td>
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
      <RunTimePanel plantId={plantId} settings={settings} />
      {filterBar}
      {/* 목록 상자 — 「관리 품목 목록 N건 … [+ 관리 품목]」 제목 줄과 표. 입고 관리 목록과 같은 짜임(사용자 지시 2026-12-06). */}
      <section className="pane list-only-pane" aria-label={ti.listLabel}>
        <div className="po-board-list-head replenishment-list-head">
          <h2 className="pane-title">{ti.listLabel}</h2>
          {list.data !== undefined && !list.isError && (
            <span className="po-board-list-count">
              {messages.common.paneList.count(list.data.page.total)}
            </span>
          )}
          <div className="po-board-list-action">
            <ListAddButton label={ti.addTarget} onClick={() => setEditing('new')} />
          </div>
        </div>
        {body()}
      </section>
      {editing !== null && (
        <ItemDialog
          item={editing === 'new' ? null : editing}
          settings={settings}
          warehouses={warehouses.data ?? []}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
};
