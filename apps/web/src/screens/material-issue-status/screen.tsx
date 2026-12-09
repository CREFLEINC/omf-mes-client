import {
  Breadcrumb,
  Button,
  Checkbox,
  Chip,
  DatePicker,
  EmptyState,
  Icon,
  Skeleton,
  Switch,
  TextField,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import type { Column } from '@crefle/web-ui';
import { useSearchParams } from 'react-router';

import {
  FilterMoreButton,
  HiddenFilterChips,
  hasChangedFilters,
  useFilterMore,
} from '../../patterns/filter-more';
import { CheckFilter } from '../../patterns/check-filter';
import { useColumnWidths } from '../../patterns/column-resize';
import { DateRangeFields } from '../../patterns/date-range-fields';
import { FilterField } from '../../patterns/filter-field';
import { InfoTip } from '../../patterns/info-tip';
import { ListDetailWorkspace } from '../../patterns/list-detail-workspace';
import { ListEmptyRow } from '../../patterns/list-empty';
import { ListAddButton } from '../../patterns/po-board';
import { PageNav } from '../../patterns/page-nav';
import { ROW_PICK_CLASS, rowPickHandlers } from '../../patterns/row-pick';
import { ScreenHeader } from '../../patterns/screen-header';
import { Segmented } from '../../patterns/segmented';
import { Select } from '../../patterns/select';
import { MaterialIssueRequestForm, readPrefill } from '../material-issue-request/screen';
import { DetailPanel } from './detail-panel';
import {
  EMPTY_FILTERS,
  nextSort,
  sortOf,
  type SortColumn,
  readFilters,
  readSelectedId,
  readView,
  toSearchParams,
  type StatusFilters,
  type StatusView,
} from './filters';
import {
  LIST_PAGE_SIZES,
  PAGE_SIZE,
  usePlannedShortage,
  statusKeys,
  usePlants,
  useRequestList,
  useWarehouseOptions,
} from './queries';
import { ShortageView } from './shortage-view';
import {
  DISPLAY_STATUSES,
  formatDay,
  formatQty,
  isReleaseFailed,
  requestShortage,
  STATUS_TONE,
  statusLabel,
} from './status';
import type { MaterialIssueRequestView } from './api-types';
import { LoadErrorAlert } from '../../patterns/load-error-banner';

const t = messages.materialIssueStatus;

type SortTexts = { toDesc: string; toAsc: string; toNone: string };

/**
 * 오른쪽 칸 작성 양식의 주소 열쇠 — `new=1` 이 양식을 열고, 나머지는 「보충 요청」이 채울 값이다(`readPrefill`).
 * 조회 · 쪽을 옮겨도 양식은 그대로 둔다(아래 `go`). 옛 주소(`?wo=…`)도 양식을 연다.
 */
const FORM_KEYS = ['new', 'wo', 'woNo', 'item', 'qty', 'reason', 'src', 'unsourced'] as const;

const isFormOpen = (params: URLSearchParams): boolean =>
  params.get('new') === '1' || params.has('wo');

const readPage = (params: URLSearchParams): number => {
  const page = Number(params.get('page'));
  return Number.isInteger(page) && page > 1 ? page : 1;
};

/** 쪽 크기. 고를 수 있는 값이 아니면 기본(50)으로 읽는다(#360). */
const readPageSize = (params: URLSearchParams): number =>
  LIST_PAGE_SIZES.find((size) => String(size) === params.get('size')) ?? PAGE_SIZE;

interface PlanGroup {
  key: string;
  title: string;
  rows: MaterialIssueRequestView[];
}

/** 계획별 묶음 — 생산계획이 없는 요청(수동 · 지금 방식)은 맨 끝 묶음. */
const groupByPlan = (rows: readonly MaterialIssueRequestView[]): PlanGroup[] => {
  const groups = new Map<string, PlanGroup>();
  for (const row of rows) {
    const key =
      row.productionPlanId === null || row.productionPlanId === undefined
        ? ''
        : String(row.productionPlanId);
    const title =
      key === ''
        ? t.planGroup.none
        : t.planGroup.title(row.productionPlanNo ?? String(row.productionPlanId));
    const group = groups.get(key) ?? { key, title, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.values()].sort((left, right) =>
    left.key === '' ? 1 : right.key === '' ? -1 : left.title.localeCompare(right.title),
  );
};

/** 「조건 더보기」에 접힌 칸 — 칩의 키. */
type HiddenFilterKey = 'plant' | 'warehouse' | 'shortageOnly' | 'failedOnly' | 'groupByPlan';

/**
 * 「출고 요청」 탭 — W-02-11 출고 요청 현황(003 · US5 · US6)과 W-02-10 추가 출고 요청을 한 탭으로 합쳤다(사용자 결정
 * 2026-12-09). 입고 관리 짜임: 위 조회 상자, 왼쪽 요청 목록(보기 「부족」이면 부족 품목), 오른쪽 상세 · 작성 양식.
 * 목록 제목 줄 「+ 출고 요청」과 부족 줄의 「보충 요청」이 오른쪽 칸에 작성 양식을 연다 — 탭을 건너가지 않는다.
 * 보기(`view`) · 조건 · 쪽 · 고른 요청(`id`) · 열린 양식(`new`)은 주소가 갖는다(screens/W-02-11.md 「진입」).
 *
 * **조회 조건 줄에 보이는 칸은 셋이다**(C-6) — 출고 작업일 · 생산일 · W/O. 공장 · 출발 생산 창고와 세 확인칸은
 * 「조건 더보기」에 접고, 처음 값과 다른 것만 칩으로 알린다(공장은 첫 공장이 처음 값이다). 상태 줄은 그대로 둔다.
 * 「초기화」는 처음 값(공장은 지금 공장)과 다를 때만 보인다.
 */
export interface MaterialIssueStatusScreenProps {
  /** 새 요청을 만들 수 있는가(W-02-10) — 아니면 「+ 출고 요청」 · 「보충 요청」을 두지 않는다(`route.tsx`). */
  canCreate?: boolean;
}

export const MaterialIssueStatusScreen = ({ canCreate = true }: MaterialIssueStatusScreenProps) => {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const formOpen = canCreate && isFormOpen(searchParams);
  /* 채울 값이 바뀌면(다른 줄의 「보충 요청」) 양식을 새로 연다 — 양식은 채울 값을 열 때 한 번만 읽는다. */
  const formKey = FORM_KEYS.map((key) => searchParams.get(key) ?? '').join('|');
  const view = readView(searchParams);
  const applied = readFilters(searchParams);
  const page = readPage(searchParams);
  const pageSize = readPageSize(searchParams);
  const selectedId = readSelectedId(searchParams);

  const plants = usePlants();
  const plantId =
    plants.data?.find((plant) => String(plant.plantId) === applied.plant)?.plantId ??
    plants.data?.[0]?.plantId ??
    null;
  const filters: StatusFilters = {
    ...applied,
    plant: plantId === null ? '' : String(plantId),
  };

  const [draft, setDraft] = useState<StatusFilters>(filters);
  const [draftSource, setDraftSource] = useState(searchParams.toString());
  /* 주소가 바뀌면(뒤로가기 · 초기화) 조건 줄을 주소 값으로 다시 세운다 — 렌더 중 갱신. */
  if (draftSource !== searchParams.toString()) {
    setDraftSource(searchParams.toString());
    setDraft(filters);
  }

  const more = useFilterMore();

  const list = useRequestList(filters, page, pageSize, view === 'list' && plantId !== null);
  const shortage = usePlannedShortage(plantId);
  const warehouses = useWarehouseOptions(plantId);

  const shortageCount =
    (shortage.data?.items.filter((row) => row.shortageQty > 0).length ?? 0) +
    (shortage.data?.unsourced?.length ?? 0);

  const go = (
    nextView: StatusView,
    next: StatusFilters,
    nextPage = 1,
    id?: number,
    nextSize = pageSize,
  ): void => {
    const params = toSearchParams(nextView, next, nextPage, nextSize);
    if (id !== undefined) params.set('id', String(id));
    /* 열린 작성 양식은 조회 · 쪽 · 보기를 옮겨도 그대로 둔다 — 적던 초안이 사라지지 않게. */
    for (const key of FORM_KEYS) {
      const value = searchParams.get(key);
      if (value !== null) params.set(key, value);
    }
    setSearchParams(params);
  };

  /*
   * 조회 — 조건 줄의 공장이 비어 있으면(공장 목록을 받기 전에 조건 줄을 세웠다) 지금 조회 중인 공장을 싣는다.
   * 빼고 보내면 주소에서 공장이 빠져 첫 공장으로 넘어갔다(omf-all-around#232 1).
   */
  const search = (): void => {
    go(view, { ...draft, plant: draft.plant === '' ? filters.plant : draft.plant });
  };

  /* 요청을 고르면 오른쪽 칸은 그 상세다 — 열려 있던 작성 양식은 닫는다. */
  const select = (id: number | null): void => {
    const params = new URLSearchParams(searchParams);
    for (const key of FORM_KEYS) params.delete(key);
    if (id === null) params.delete('id');
    else params.set('id', String(id));
    setSearchParams(params);
  };

  /* 「+ 출고 요청」 — 고른 요청을 풀고 빈 양식을 연다. */
  const openForm = (): void => {
    const params = new URLSearchParams(searchParams);
    for (const key of FORM_KEYS) params.delete(key);
    params.delete('id');
    params.set('new', '1');
    setSearchParams(params);
  };

  const closeForm = (): void => {
    const params = new URLSearchParams(searchParams);
    for (const key of FORM_KEYS) params.delete(key);
    setSearchParams(params);
  };

  /* 초기화는 공장을 남긴다. 주소가 그대로여도(이미 처음 값) 조건 줄의 고친 값은 되돌린다. */
  /* 초기화는 「출고 완료일」 정렬도 풀어 서버 기본 순서로 돌아간다(FR-023a · 사용자 결정 2026-12-01). */
  const resetFilters: StatusFilters = { ...EMPTY_FILTERS, plant: filters.plant };
  /* 「출고 예정일」 · 「출고 완료일」 열 제목: 내림차순 → 오름차순 → 기본(FR-023a · 사용자 지시 2026-12-09). 1쪽으로. */
  const sortBy = (column: SortColumn): void => {
    go(view, { ...filters, sort: nextSort(filters.sort, column) });
  };
  const sortHeader = (column: SortColumn, label: string, texts: SortTexts): ReactNode => {
    const direction = sortOf(filters.sort, column);
    return (
      <button
        type="button"
        className="material-issue-status-sort"
        aria-label={
          direction === 'none'
            ? texts.toDesc
            : direction === 'descending'
              ? texts.toAsc
              : texts.toNone
        }
        onClick={() => sortBy(column)}
      >
        {label}
        <Icon
          name={
            direction === 'descending'
              ? 'arrow_downward'
              : direction === 'ascending'
                ? 'arrow_upward'
                : 'unfold_more'
          }
          size={16}
        />
      </button>
    );
  };
  /*
   * 목록 열 — 상태가 맨 앞, W/O 열은 뺐다(상세에 있음) · 폭은 머리칸 끝을 끌어 바꾸고 브라우저에 남는다(사용자 지시 2026-12-09).
   */
  const listColumns = useColumnWidths<MaterialIssueRequestView>(
    'omf-mes:material-issue-status:columns:list',
    [
      { key: 'status', header: t.columns.status, width: '96px', align: 'center' },
      { key: 'requestNo', header: t.columns.requestNo, width: '184px' },
      {
        key: 'issueWorkDate',
        header: sortHeader('wd', t.columns.issueWorkDate, t.sort.issueWorkDate),
        width: '112px',
        align: 'center',
      },
      {
        key: 'issueCompletedDate',
        header: sortHeader('cd', t.columns.issueCompletedDate, t.sort.issueCompletedDate),
        width: '112px',
        align: 'center',
      },
      { key: 'sourceWarehouse', header: t.columns.sourceWarehouse },
      { key: 'lineCount', header: t.columns.lineCount, width: '72px', align: 'end' },
      { key: 'shortage', header: t.columns.shortage, width: '112px', align: 'end' },
    ] satisfies Column<MaterialIssueRequestView>[],
  );
  const sortedAria = (key: string): 'descending' | 'ascending' | 'none' | undefined =>
    key === 'issueWorkDate'
      ? sortOf(filters.sort, 'wd')
      : key === 'issueCompletedDate'
        ? sortOf(filters.sort, 'cd')
        : undefined;
  const reset = (): void => {
    setDraft(resetFilters);
    go(view, resetFilters);
  };
  const isChanged = hasChangedFilters(
    resetFilters,
    { ...draft, plant: draft.plant === '' ? filters.plant : draft.plant },
    filters,
  );

  /* 접힌 칸의 조건만 칩으로 — 보이는 칸(출고 작업일 · 생산일 · W/O)은 칩으로 겹쳐 적지 않는다. */
  const firstPlant = plants.data?.[0];
  const plantName = plants.data?.find((plant) => plant.plantId === plantId)?.plantName;
  const warehouseName =
    warehouses.data?.find((option) => option.value === filters.warehouse)?.label ??
    filters.warehouse;
  const hiddenChips = [
    ...(firstPlant !== undefined && plantId !== firstPlant.plantId
      ? [{ key: 'plant' as const, label: t.filters.chipPlant(plantName ?? filters.plant) }]
      : []),
    ...(filters.warehouse === ''
      ? []
      : [{ key: 'warehouse' as const, label: t.filters.chipSourceWarehouse(warehouseName) }]),
    ...(filters.shortageOnly
      ? [{ key: 'shortageOnly' as const, label: t.filters.hasShortage }]
      : []),
    ...(filters.failedOnly ? [{ key: 'failedOnly' as const, label: t.filters.releaseFailed }] : []),
    ...(filters.groupByPlan ? [{ key: 'groupByPlan' as const, label: t.filters.groupByPlan }] : []),
  ];
  const removeHidden = (key: HiddenFilterKey): void => {
    switch (key) {
      /* 공장을 풀면 첫 공장으로 돌아간다. 출발 생산 창고는 공장에 딸려 함께 비운다. */
      case 'plant':
        go(view, { ...filters, plant: '', warehouse: '' });
        return;
      case 'warehouse':
        go(view, { ...filters, warehouse: '' });
        return;
      case 'groupByPlan':
        go(view, { ...filters, groupByPlan: false }, page);
        return;
      default:
        go(view, { ...filters, [key]: false });
    }
  };

  /*
   * 조회 줄 — W/O 진행현황 · 작업계획 · 입고 관리와 같은 모양(사용자 지시 2026-12-04 「참고해서 compact 하게」): 칸 위에 이름,
   * 폭이 정해진 칸 한 줄, 줄 오른쪽 끝에 [조회] [초기화] [조건 더보기]. 펼친 칸은 줄을 바꾸지 않고 W/O 칸 뒤에 잇는다.
   * 상태는 이 줄이 아니라 표 바로 위 확인칸 줄이 맡는다(누르면 바로 조회).
   */
  /*
   * [요청 목록 | 부족] 보기 단추는 조회 상자 맨 앞 「보기」 칸(사용자 지시 2026-12-07 「필터 카드로」) — 예전엔 탭 막대 오른쪽이었다.
   * 모양은 생산 창고 보충 · 폐기 품의의 보기 단추와 같다. 「부족」 보기의 두 묶음과 보충 방법은 단추 옆 ⓘ.
   */
  const viewSwitch = (
    <div className="field-cell replenishment-view-switch">
      <span className="field-label" aria-hidden="true">
        {t.views.label}
      </span>
      <span className="material-issue-status-view-switch">
        <Segmented
          label={t.views.label}
          options={[
            { value: 'list', label: t.views.list },
            {
              value: 'shortage',
              label: shortageCount > 0 ? t.views.shortageCount(shortageCount) : t.views.shortage,
            },
          ]}
          value={view}
          onChange={(next) => go(next, filters)}
        />
        {view === 'shortage' && <InfoTip text={t.shortage.intro} />}
      </span>
    </div>
  );

  /* 조회 상자의 안 — 상자(`pane`)는 `ListDetailWorkspace` 가 씌운다. */
  const filterBar = (
    <div className="material-issue-status-filters filter-field-surface">
      <div className="filter-bar material-issue-status-filter-row">
        {viewSwitch}
        {/* FR-023 — 출고 예정일 하나(범위 아님). 비우면 날짜로 거르지 않는다. */}
        <FilterField label={t.filters.issueWorkDate} className="filter-field-sm">
          {(id) => (
            <DatePicker
              clearable
              id={id}
              placeholder={t.filters.datePlaceholder}
              value={draft.workDate === '' ? null : draft.workDate}
              onChange={(value) => setDraft({ ...draft, workDate: value ?? '' })}
            />
          )}
        </FilterField>
        {/* FR-023b — 출고 완료일 하나. 비우면 날짜로 거르지 않는다. */}
        <FilterField label={t.filters.issueCompletedDate} className="filter-field-sm">
          {(id) => (
            <DatePicker
              clearable
              id={id}
              placeholder={t.filters.datePlaceholder}
              value={draft.doneDate === '' ? null : draft.doneDate}
              onChange={(value) => setDraft({ ...draft, doneDate: value ?? '' })}
            />
          )}
        </FilterField>
        <DateRangeFields
          clearable
          className="filter-field-sm"
          placeholder={t.filters.datePlaceholder}
          startLabel={t.filters.productionDateFrom}
          endLabel={t.filters.productionDateTo}
          from={draft.prodFrom}
          to={draft.prodTo}
          onChange={(prodFrom, prodTo) => setDraft({ ...draft, prodFrom, prodTo })}
        />
        <div className="field-cell filter-field-md">
          <TextField
            leadingIcon={<Icon name="search" size={18} />}
            label={t.filters.workOrder}
            placeholder={t.filters.workOrderPlaceholder}
            value={draft.q}
            onChange={(event) => setDraft({ ...draft, q: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') search();
            }}
          />
        </div>
        {/* `hidden` 은 감싸는 상자에 둔다 — 줄의 display 가 속성을 덮는다. */}
        <div id={more.id} className="material-issue-status-filter-more" hidden={!more.isOpen}>
          <div className="filter-bar material-issue-status-filter-row">
            <FilterField label={t.filters.plant} className="filter-field-place">
              {(id) => (
                <Select
                  id={id}
                  /* 처음 열 때(주소에 공장이 없거나 목록을 받기 전)도 실제 조회 중인 공장을 보인다(G2 2). */
                  value={draft.plant === '' ? filters.plant : draft.plant}
                  options={(plants.data ?? []).map((plant) => ({
                    value: String(plant.plantId),
                    label: plant.plantName,
                  }))}
                  onChange={(value) => setDraft({ ...draft, plant: value, warehouse: '' })}
                />
              )}
            </FilterField>
            <FilterField label={t.filters.sourceWarehouse} className="filter-field-place">
              {(id) => (
                <Select
                  id={id}
                  value={draft.warehouse}
                  options={[{ value: '', label: t.filters.all }, ...(warehouses.data ?? [])]}
                  onChange={(value) => setDraft({ ...draft, warehouse: value })}
                />
              )}
            </FilterField>
            <div className="material-issue-status-filter-check">
              <Checkbox
                checked={filters.shortageOnly}
                onChange={(event) => go(view, { ...filters, shortageOnly: event.target.checked })}
              >
                {t.filters.hasShortage}
              </Checkbox>
              <Checkbox
                checked={filters.failedOnly}
                onChange={(event) => go(view, { ...filters, failedOnly: event.target.checked })}
              >
                {t.filters.releaseFailed}
              </Checkbox>
              <Switch
                label={t.filters.groupByPlan}
                checked={filters.groupByPlan}
                onChange={(event) =>
                  go(view, { ...filters, groupByPlan: event.target.checked }, page)
                }
              />
            </div>
          </div>
        </div>
        <div className="filter-actions material-issue-status-filter-buttons">
          <Button onClick={search}>{t.filters.search}</Button>
          {isChanged && (
            <Button variant="outlined" onClick={reset}>
              {t.filters.reset}
            </Button>
          )}
          <FilterMoreButton open={more.isOpen} controlsId={more.id} onToggle={more.toggle} />
        </div>
      </div>
      <HiddenFilterChips open={more.isOpen} chips={hiddenChips} onRemove={removeHidden} />
    </div>
  );

  /* 상태 — 표 바로 위 한 줄(W/O 진행현황의 상태 줄과 같은 자리). 여럿 고를 수 있고, 누르면 바로 조회한다. */
  const statusChecks = (
    <CheckFilter
      label={t.filters.status}
      allLabel={t.filters.all}
      options={DISPLAY_STATUSES.map((status) => ({ value: status, label: t.status[status] }))}
      selected={filters.statuses}
      onChange={(statuses) => go(view, { ...filters, statuses })}
    />
  );

  const row = (request: MaterialIssueRequestView): ReactNode => (
    <tr
      key={request.materialIssueRequestId}
      aria-selected={request.materialIssueRequestId === selectedId}
    >
      <td data-align="center">
        <span className="material-issue-status-chips">
          <Chip size="sm" status={STATUS_TONE[request.displayStatus]}>
            {statusLabel(request)}
          </Chip>
          {isReleaseFailed(request) && (
            <Chip size="sm" status="error">
              {t.releaseFailed}
            </Chip>
          )}
        </span>
      </td>
      <td>
        <button
          type="button"
          className={`link-cell ${ROW_PICK_CLASS}`}
          aria-current={request.materialIssueRequestId === selectedId ? 'true' : undefined}
          /* 고른 줄을 한 번 더 누르면 고르기를 푼다(사용자 지시 2026-11-27 · #360). */
          onClick={() =>
            select(
              request.materialIssueRequestId === selectedId ? null : request.materialIssueRequestId,
            )
          }
        >
          {request.issueRequestNo}
        </button>
      </td>
      <td data-align="center">{formatDay(request.issueWorkDate)}</td>
      <td data-align="center">
        {request.issueCompletedDate === null || request.issueCompletedDate === undefined
          ? ''
          : formatDay(request.issueCompletedDate)}
      </td>
      <td>{request.sourceWarehouseName ?? '—'}</td>
      <td data-align="end">{String(request.lineCount)}</td>
      <td data-align="end">
        {requestShortage(request) > 0 && (
          <Chip size="sm" status="warning">
            {t.shortageChip(formatQty(requestShortage(request)))}
          </Chip>
        )}
      </td>
    </tr>
  );

  const listBody = (): ReactNode => {
    if (list.isError) {
      return <LoadErrorAlert error={list.error} onRetry={() => void list.refetch()} />;
    }
    if (list.data === undefined) return <Skeleton variant="rect" height="16rem" />;
    const items = list.data.items;
    const groups: PlanGroup[] = filters.groupByPlan
      ? groupByPlan(items)
      : [{ key: 'all', title: '', rows: items }];
    const total = list.data.page.total;

    return (
      <>
        {/*
         * 표는 테두리 상자 안(W/O 진행현황 · 작업계획과 같은 회색 머리줄) — 좁으면 상자 안에서 가로로 민다.
         * 오른쪽에 상세가 서며 열을 줄였다(사용자 결정 2026-12-09): 생산일 · 입고지는 상세로. 출고 완료일은 정렬(FR-023a)이
         * 걸린 열이라 남긴다.
         */}
        <div className="material-issue-status-box" style={listColumns.style}>
          <table
            className="material-issue-status-table is-resizable"
            aria-label={t.views.list}
            {...rowPickHandlers}
          >
            <colgroup>
              {listColumns.columns.map((column) => (
                <col
                  key={column.key}
                  style={column.width === undefined ? undefined : { width: column.width }}
                />
              ))}
            </colgroup>
            <thead>
              <tr>
                {listColumns.columns.map((column) => (
                  <th key={column.key} scope="col" aria-sort={sortedAria(column.key)}>
                    {column.header}
                  </th>
                ))}
              </tr>
            </thead>
            {items.length === 0 ? (
              <tbody>
                <ListEmptyRow
                  colSpan={listColumns.columns.length}
                  title={t.empty.title}
                  description={t.empty.description}
                />
              </tbody>
            ) : null}
            {groups.map((group) => (
              <tbody key={group.key}>
                {filters.groupByPlan && (
                  <tr className="material-issue-status-group">
                    <th scope="rowgroup" colSpan={listColumns.columns.length}>
                      <strong>{group.title}</strong>{' '}
                      <span className="field-note">
                        {t.planGroup.meta(
                          group.rows.length,
                          group.rows.filter((request) => requestShortage(request) > 0).length,
                        )}
                      </span>
                    </th>
                  </tr>
                )}
                {group.rows.map(row)}
              </tbody>
            ))}
          </table>
        </div>
        {/* 공용 쪽 이동 줄 — 1쪽 · 0건이어도 늘 보인다. 쪽 크기를 바꾸면 첫 쪽부터 다시 받는다(#360). */}
        <PageNav
          meta={{ page, size: pageSize, total }}
          onChangePage={(nextPage) => go('list', filters, nextPage)}
          sizes={LIST_PAGE_SIZES}
          onChangeSize={(nextSize) => go('list', filters, 1, undefined, nextSize)}
        />
      </>
    );
  };

  /* 공장을 아직 모르면 목록 · 부족을 그리지 않는다 — 공장으로 거르는 조회다. */
  const plantGate = (): ReactNode => {
    if (plants.isError) {
      return <LoadErrorAlert error={plants.error} onRetry={() => void plants.refetch()} />;
    }
    if (plants.isPending) return <Skeleton variant="rect" height="16rem" />;
    if (plantId === null) return <EmptyState size="sm" title={t.empty.noPlant} />;
    return null;
  };

  const listContent = (): ReactNode => {
    const gate = plantGate();
    if (gate !== null) return gate;
    if (view === 'shortage') {
      return (
        <ShortageView
          data={shortage.data}
          isPending={shortage.isPending}
          isError={shortage.isError}
          error={shortage.error}
          onRetry={() => void shortage.refetch()}
          plant={filters.plant}
          canReplenish={canCreate}
        />
      );
    }
    return (
      <>
        {statusChecks}
        {listBody()}
      </>
    );
  };

  /*
   * 오른쪽 칸 — 열린 작성 양식이 먼저, 그다음 고른 요청의 상세(요청 목록 보기만), 둘 다 없으면 고르라는 빈 칸.
   * 상세는 예전엔 덮는 창이었다(2026-12-04 결정) — 두 탭을 합치며 입고 관리 짜임 좌우로 바꿨다(사용자 결정 2026-12-09).
   */
  const detailContent = (): ReactNode => {
    if (formOpen) {
      return (
        <MaterialIssueRequestForm
          key={formKey}
          prefill={readPrefill(searchParams)}
          onClose={closeForm}
          onShowExisting={(workOrderNo) => {
            /* 왼쪽 목록을 이 W/O 로 거른다 — 작성 양식은 `go` 가 그대로 둔다. */
            go('list', { ...filters, q: workOrderNo });
          }}
          onCreated={() => {
            /* 새 요청이 목록 · 부족에 바로 보이게 다시 받는다. */
            void queryClient.invalidateQueries({ queryKey: statusKeys.all });
          }}
        />
      );
    }
    if (view === 'list' && selectedId !== null) {
      return <DetailPanel key={selectedId} requestId={selectedId} />;
    }
    return view === 'shortage' ? (
      <EmptyState
        size="sm"
        title={t.noSelection.shortageTitle}
        description={t.noSelection.shortageDescription}
      />
    ) : (
      <EmptyState size="sm" title={t.noSelection.title} description={t.noSelection.description} />
    );
  };

  return (
    <>
      <ScreenHeader
        title={t.title}
        breadcrumb={
          <Breadcrumb
            items={[
              { label: t.breadcrumb.root },
              { label: t.breadcrumb.parent },
              { label: t.title },
            ]}
            aria-label={messages.common.shell.breadcrumb}
          />
        }
      />
      {/*
       * 조회 상자 · 목록 · 오른쪽 칸 — 입고 관리 짜임(사용자 결정 2026-12-09 「출고 요청」 탭 합치기 시안 ①~③).
       * 「부족」 보기는 거를 조건이 없어 조회 상자에 보기 단추만 둔다.
       */}
      <ListDetailWorkspace
        storageKey="omf-mes:material-issue"
        filter={{
          label: t.filters.label,
          content:
            view === 'shortage' ? (
              <div className="material-issue-status-filters filter-field-surface">
                <div className="filter-bar material-issue-status-filter-row">{viewSwitch}</div>
              </div>
            ) : (
              filterBar
            ),
        }}
        list={{
          label: view === 'shortage' ? t.shortageTitle : t.listTitle,
          title: view === 'shortage' ? t.shortageTitle : t.listTitle,
          count:
            view === 'shortage'
              ? shortage.data === undefined
                ? undefined
                : shortageCount
              : list.data?.page.total,
          content: listContent(),
          ...(view === 'list' && canCreate
            ? { add: <ListAddButton label={t.add} onClick={openForm} /> }
            : {}),
        }}
        detail={{
          label: formOpen ? messages.materialIssueRequest.form.title : t.detail.label,
          className: 'material-issue-pane-detail',
          content: detailContent(),
        }}
      />
    </>
  );
};
