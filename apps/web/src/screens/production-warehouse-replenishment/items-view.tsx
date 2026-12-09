import { Button, Checkbox, Chip, Icon, Skeleton } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type FormEvent, type ReactNode } from 'react';

import { CutHint } from '../../patterns/cut-hint';
import { FilterField } from '../../patterns/filter-field';
import { ItemSelect } from '../../patterns/item-select';
import { ListEmptyRow } from '../../patterns/list-empty';
import { LoadErrorAlert } from '../../patterns/load-error-banner';
import { PageNav } from '../../patterns/page-nav';
import { ListAddButton } from '../../patterns/po-board';
import { Select } from '../../patterns/select';
import type { ReplenishmentItem, ReplenishmentSettings } from './api-types';
import type { ItemFilters } from './filters';
import { ItemDialog } from './items-dialog';
import { sourceOptions, useItemList, useWarehouses } from './queries';
import { STATUS_TONE, formatQty } from './types';

const t = messages.productionWarehouseReplenishment;
const ti = t.items;
const ta = t.autoSettings;

/** 조회 줄이 고치는 조건 — 생산 창고는 왼쪽 목록에서 고른다. */
type ItemConditions = Pick<ItemFilters, 'item' | 'source' | 'belowOnly'>;

const EMPTY_CONDITIONS: ItemConditions = { item: '', source: '', belowOnly: false };

const conditionsOf = (filters: ItemFilters): ItemConditions => ({
  item: filters.item,
  source: filters.source,
  belowOnly: filters.belowOnly,
});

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

/* ───────────────────────── 조회 상자 — 관리 품목 조건 ───────────────────────── */

export interface ItemFilterBarProps {
  plantId: number;
  filters: ItemFilters;
  onSearch: (filters: ItemFilters) => void;
  /** 줄 오른쪽 끝 — 공장 기본 시각. */
  trailing?: ReactNode;
}

/**
 * 조회 줄 — 품목 · 출고 창고 · 보충 필요 품목만 · [조회](입고 관리 · 입하/입고 작업 기록과 같은 칸 위 이름 한 줄). 오른쪽에서
 * 고른 생산 창고의 관리 품목을 거른다. 「초기화」는 처음 값과 다를 때만 보인다(C-6).
 */
export const ItemFilterBar = ({ plantId, filters, onSearch, trailing }: ItemFilterBarProps) => {
  const applied = conditionsOf(filters);
  const [draft, setDraft] = useState<ItemConditions>(applied);
  const [draftSource, setDraftSource] = useState(applied);
  if (JSON.stringify(draftSource) !== JSON.stringify(applied)) {
    setDraftSource(applied);
    setDraft(applied);
  }
  const warehouses = useWarehouses(plantId);
  const isChanged =
    JSON.stringify(draft) !== JSON.stringify(EMPTY_CONDITIONS) ||
    JSON.stringify(applied) !== JSON.stringify(EMPTY_CONDITIONS);
  const search = (next: ItemConditions): void => onSearch({ ...filters, ...next });
  const submit = (event: FormEvent): void => {
    event.preventDefault();
    search(draft);
  };

  return (
    <form
      className="filter-bar replenishment-filter-row replenishment-auto-filter"
      onSubmit={submit}
    >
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
          onChange={(event) => search({ ...draft, belowOnly: event.target.checked })}
        >
          {ti.filters.belowOnly}
        </Checkbox>
      </div>
      <div className="field-cell field-cell-unlabeled filter-actions-end">
        <div className="filter-actions">
          <Button type="submit">{t.common.search}</Button>
          {isChanged && (
            <Button
              variant="outlined"
              onClick={() => {
                setDraft(EMPTY_CONDITIONS);
                search(EMPTY_CONDITIONS);
              }}
            >
              {t.common.reset}
            </Button>
          )}
        </div>
      </div>
      {trailing}
    </form>
  );
};

/* ───────────────────────── 오른쪽 아래 — 고른 창고의 관리 품목 ───────────────────────── */

export interface ManagedItemsSectionProps {
  plantId: number;
  settings: ReplenishmentSettings;
  /** 왼쪽에서 고른 생산 창고 · 조회 줄 조건. */
  filters: ItemFilters;
  page: number;
  onPage: (page: number) => void;
  /** 한 쪽 건수와 고를 크기(10 · 20 · 50) — 바꾸면 첫 쪽으로 간다(품질 화면과 같다 · #360). */
  pageSize: number;
  pageSizes: readonly number[];
  onPageSize: (size: number) => void;
}

/**
 * 관리 품목(US4) — 고른 생산 창고의 보충 기준(보충 기준 수량 · 목표 재고 수량 · 출고 창고)과 생산 창고 재고 현황. 제목 줄
 * 「관리 품목 N건 … [+ 관리 품목 등록]」(입하/입고 작업 기록 상세의 구획 제목 줄과 같은 모양), 줄 끝 [수정].
 */
export const ManagedItemsSection = ({
  plantId,
  settings,
  filters,
  page,
  onPage,
  pageSize,
  pageSizes,
  onPageSize,
}: ManagedItemsSectionProps) => {
  /** 열린 창 — `null` 은 닫힘, `'new'` 는 추가. */
  const [editing, setEditing] = useState<ReplenishmentItem | 'new' | null>(null);
  const list = useItemList(plantId, filters, page, true, pageSize);
  const warehouses = useWarehouses(plantId);
  const filtered = JSON.stringify(conditionsOf(filters)) !== JSON.stringify(EMPTY_CONDITIONS);

  const body = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="10rem" />;
    const total = list.data.page.total;
    return (
      <>
        <div className="replenishment-table-scroll replenishment-box">
          {/*
           * 2단 머리 — 품목 정보 · 보충 기준 · 출고 정보 · 생산 창고 재고 현황(사용자 지시 2026-12-08 · #472). 생산 창고는 왼쪽에서
           * 골랐으니 열에서 뺐다. 재고 수량 넷은 모두 고른 생산 창고 기준이다.
           */}
          <table
            className="replenishment-table is-wrap-head replenishment-items-table"
            aria-label={ti.listLabel}
          >
            {/*
             * 열 폭은 rem 고정 — 머리 글이 두 줄 안에 들게(「보충 기준 수량」이 세 줄로 꺾였다). 품목명이 남은 폭을 쓰고, 상세가
             * 좁으면 표 상자 안에서 가로로 민다(app.css 최소 폭). 그때도 [수정]이 보이게 처리 칸은 오른쪽에 붙는다.
             */}
            <colgroup>
              {/* 행 번호(사용자 지시 2026-12-09). */}
              <col style={{ width: '2.75rem' }} />
              {/* 품목코드(040101-00064 · 고정폭 글꼴)가 칸 안에 들게 — 6.5rem 에선 품목명 칸으로 넘쳐 붙어 보였다. */}
              <col style={{ width: '7.5rem' }} />
              <col />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '2.75rem' }} />
              <col style={{ width: '7rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '4.5rem' }} />
              <col style={{ width: '6rem' }} />
              {/* [수정] 단추가 칸 안에 들게 처리 칸은 고정 폭(omf-all-around#483). */}
              <col style={{ width: '5rem' }} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" rowSpan={2}>
                  {ti.columns.no}
                </th>
                <th scope="colgroup" colSpan={2}>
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
              {list.data.items.map((row, index) => (
                /* 수정 창은 줄 끝 [수정] 단추로만 연다 — 행 누르기 · 품목코드 링크와 겹치지 않게(사용자 지시 2026-12-08 · #472). */
                <tr key={row.replenishmentItemId}>
                  <td data-align="end">{(page - 1) * pageSize + index + 1}</td>
                  <td className="replenishment-code">{row.itemCode}</td>
                  <td>
                    <CutHint className="cut-hint-text" text={row.itemName}>
                      {row.itemName}
                    </CutHint>
                  </td>
                  <td data-align="center">{formatQty(row.reorderPointQty)}</td>
                  <td data-align="center">{formatQty(row.targetQty)}</td>
                  <td data-align="center">{row.uomCode}</td>
                  <td>
                    <CutHint
                      className="cut-hint-text"
                      text={`${row.sourceWarehouseCode} ${row.sourceWarehouseName}`}
                    >{`${row.sourceWarehouseCode} ${row.sourceWarehouseName}`}</CutHint>
                  </td>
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

  return (
    <section className="replenishment-section" aria-label={ti.listLabel}>
      <div className="replenishment-section-head">
        <h3 className="replenishment-section-title">{ta.managedTitle}</h3>
        {list.data !== undefined && !list.isError && (
          <span className="replenishment-section-count">
            {messages.common.paneList.count(list.data.page.total)}
          </span>
        )}
        <span className="replenishment-section-actions">
          <ListAddButton label={ti.addTarget} onClick={() => setEditing('new')} />
        </span>
      </div>
      {body()}
      {editing !== null && (
        <ItemDialog
          item={editing === 'new' ? null : editing}
          settings={settings}
          warehouses={warehouses.data ?? []}
          {...(filters.warehouse === '' ? {} : { defaultWarehouseId: Number(filters.warehouse) })}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
};
