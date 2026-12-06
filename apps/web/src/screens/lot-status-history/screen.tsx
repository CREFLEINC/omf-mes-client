import { Breadcrumb, Chip, EmptyState, PageHeader } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';

import { usePageHub } from '../../patterns/page-hub';
import { PaneSplitter, useFitToViewport, usePaneSplit } from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import {
  ALL_LOT_TYPES,
  EMPTY_HISTORY_FILTERS,
  EMPTY_LOT_FILTERS,
  readHistoryFilters,
  readHistoryPage,
  readLotFilters,
  readLotPage,
  readLotPageSize,
  type LotPageSize,
  readMode,
  readSelectedLotId,
  toAppliedHistorySearchParams,
  toAppliedLotSearchParams,
  toInboundLotParam,
  toModeSearchParams,
  withLotPageSize,
  withSelectedLot,
  type HistoryFilters,
  type LotFilters,
  type LotStatusSort,
  type ScreenMode,
} from './filters';
import { CurrentResults } from './current-results';
import { HistoryFilterBar } from './history-filter-bar';
import { HistoryLotDetail, HistoryResults } from './history-results';
import { LotDetailPane } from './lot-detail-pane';
import { LotFilterBar, type FilterOption } from './lot-filter-bar';
import { useLotStatusOptions, useLotTypeOptions, type LotCodeOption } from './options';
import { useWarehouseReferenceOptions, type ReferenceOption } from './reference-options';
import { useLotActorOptions, useLotHistoryTimeline } from './queries';
import { PaneEmptyIcon } from '../../patterns/pane-empty-icon';

const t = messages.lotStatusHistory;
const hubText = messages.common.inspectionHub;

const MODES: readonly ScreenMode[] = ['lot', 'history'];

/* 좌우 · 상하 배치는 검사 조회·판정 묶음과 따로 기억한다. */
const LOT_STATUS_ORIENTATION_KEY = 'omf-mes:lot-status:split-orientation';
const LOT_STATUS_HISTORY_ORIENTATION_KEY = 'omf-mes:lot-status-history:split-orientation';

interface ModeSwitchProps {
  mode: ScreenMode;
  onChange: (mode: ScreenMode) => void;
  /** 방식을 바꾼 직후다 — 단추가 새 카드에 다시 서므로 눌렀던 자리(고른 단추)로 초점을 돌린다. */
  focusOnMount: ScreenMode | null;
  onFocused: () => void;
}

/** 조회 방식(LOT 번호 · 이력) — 조회 조건 카드 맨 위, 아래 조건 줄과 선으로 가른다(사용자 시안 2026-10-30). */
const ModeSwitch = ({ mode, onChange, focusOnMount, onFocused }: ModeSwitchProps) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focusOnMount !== mode) return;
    ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    onFocused();
  }, [focusOnMount, mode, onFocused]);

  return (
    <div ref={ref} className="lot-status-mode" role="group" aria-labelledby="lot-status-mode-label">
      <span className="field-label" id="lot-status-mode-label">
        {t.modes.label}
      </span>
      {MODES.map((value) => (
        <Chip
          key={value}
          variant="filter"
          size="sm"
          selected={mode === value}
          onSelectedChange={() => {
            if (value !== mode) onChange(value);
          }}
        >
          {t.modes[value]}
        </Chip>
      ))}
    </div>
  );
};

const inactiveLabel = (label: string, isActive: boolean): string =>
  isActive ? label : t.values.inactive(label);

const toCodeOptions = (items: readonly LotCodeOption[] | undefined): FilterOption[] =>
  items?.map((item) => ({
    value: item.code,
    label: inactiveLabel(item.label, item.isActive),
  })) ?? [];

const toReferenceOptions = (items: readonly ReferenceOption[] | undefined): FilterOption[] =>
  items?.map((item) => ({
    value: item.value,
    label: inactiveLabel(item.label, item.isActive),
  })) ?? [];

interface LotModeProps {
  modeSwitch: ReactNode;
  filters: LotFilters;
  page: number;
  selectedLotId: number | null;
  onSearch: (filters: LotFilters) => void;
  onReset: () => void;
  onSortChange: (sort: LotStatusSort) => void;
  onPageChange: (page: number) => void;
  pageSize: LotPageSize;
  onPageSizeChange: (size: LotPageSize) => void;
  onSelectLot: (lotId: number | null) => void;
}

const LotMode = ({
  modeSwitch,
  filters,
  page,
  selectedLotId,
  onSearch,
  onReset,
  onSortChange,
  onPageChange,
  pageSize,
  onPageSizeChange,
  onSelectLot,
}: LotModeProps) => {
  const lotTypes = useLotTypeOptions();
  const lotStatuses = useLotStatusOptions();
  const warehouses = useWarehouseReferenceOptions();

  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:lot-status:split', 0.5);
  const [listTotal, setListTotal] = useState<number | undefined>(undefined);
  const layout = useSplitOrientation(LOT_STATUS_ORIENTATION_KEY);

  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
    count: listTotal,
  };
  return (
    <div className="lot-status-workspace">
      <section ref={aboveRef} className="pane lot-status-search" aria-label={t.lotFilter.pane}>
        {modeSwitch !== null && <div className="lot-status-search-head">{modeSwitch}</div>}
        <LotFilterBar
          appliedFilters={filters}
          lotTypeOptions={toCodeOptions(lotTypes.data?.items)}
          warehouseOptions={toReferenceOptions(warehouses.data?.entries)}
          onSearch={onSearch}
          onReset={onReset}
        />
      </section>
      {/* 목록과 LOT 상세를 나란히(상하 배치면 위아래로) 둔다 — 종전에는 상세가 창으로 떴다(사용자 2026-10-30). */}
      <div
        ref={splitRef}
        className={`po-board-split inspection-split lot-status-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <CurrentResults
          onTotalChange={setListTotal}
          collapse={listCollapse}
          filters={filters}
          page={page}
          statusOptions={toCodeOptions(lotStatuses.data?.items)}
          lotTypeOptions={toCodeOptions(lotTypes.data?.items)}
          onSortChange={onSortChange}
          onPageChange={onPageChange}
          pageSize={pageSize}
          onPageSizeChange={onPageSizeChange}
          onSelectLot={onSelectLot}
          selectedLotId={selectedLotId}
          /* 005 FR-035 — 그 입하 LOT 으로 거른다. 다른 조건은 그대로, 쪽은 1로(조회 단추와 같은 길). */
          onFilterInboundLot={(ref) =>
            onSearch({
              ...filters,
              inboundLot: toInboundLotParam(ref),
              lotType: filters.lotType === '' ? ALL_LOT_TYPES : filters.lotType,
            })
          }
        />
        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}
        <section
          className="pane lot-status-pane lot-status-detail-dialog"
          aria-label={t.detail.title}
        >
          {selectedLotId === null ? (
            /* 고른 LOT 이 없으면 아이콘과 한 줄 안내만 — 칸 제목 「LOT 상세」는 두지 않는다(omf-all-around#228). */
            <>
              <EmptyState
                size="sm"
                icon={<PaneEmptyIcon name="layers" />}
                title={t.detail.pick}
                description={t.detail.pickHint}
              />
            </>
          ) : (
            <LotDetailPane
              key={selectedLotId}
              lotId={selectedLotId}
              lotTypeOptions={toCodeOptions(lotTypes.data?.items)}
              statusOptions={toCodeOptions(lotStatuses.data?.items)}
            />
          )}
        </section>
      </div>
    </div>
  );
};

interface HistoryModeProps {
  modeSwitch: ReactNode;
  filters: HistoryFilters;
  page: number;
  onSearch: (filters: HistoryFilters) => void;
  onReset: () => void;
  onPageChange: (page: number) => void;
}

const HistoryMode = ({
  modeSwitch,
  filters,
  page,
  onSearch,
  onReset,
  onPageChange,
}: HistoryModeProps) => {
  const actors = useLotActorOptions(true);
  const lotStatuses = useLotStatusOptions();
  const appUserName = (appUserId: number): string | null => {
    const actor = actors.data?.items.find((item) => item.appUserId === appUserId);
    if (actor === undefined) return null;
    return actor.userName === '' ? actor.loginId : actor.userName;
  };
  const actorOptions: FilterOption[] =
    actors.data?.items.map((actor) => ({
      value: String(actor.appUserId),
      label: inactiveLabel(actor.userName === '' ? actor.loginId : actor.userName, actor.isActive),
    })) ?? [];

  /*
   * 목록 · 상세 두 칸을 처음부터 둔다 — 좌우 · 상하 배치와 가운데 막대는 LOT 현황 · 검사 조회·판정과 같다
   * (사용자 2026-11-02). 배치 · 비율은 LOT 현황과 따로 기억한다.
   */
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:lot-status-history:split', 0.5);
  const [listTotal, setListTotal] = useState<number | undefined>(undefined);
  const layout = useSplitOrientation(LOT_STATUS_HISTORY_ORIENTATION_KEY);
  const [selected, setSelected] = useState<{ key: string; lotId: number } | null>(null);
  /* 이력을 상태로 거르던 탭 줄 칩은 걷었다(사용자 지시 2026-12-04) — 받은 이력을 다 보인다. */
  const statusFilter = '';
  const offsetMinutes = -new Date().getTimezoneOffset();
  const history = useLotHistoryTimeline(filters, offsetMinutes);
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
    count: listTotal,
  };
  return (
    <div className="lot-status-workspace">
      <section ref={aboveRef} className="pane lot-status-search" aria-label={t.historyFilter.pane}>
        {modeSwitch !== null && <div className="lot-status-search-head">{modeSwitch}</div>}
        <HistoryFilterBar
          appliedFilters={filters}
          actorOptions={actorOptions}
          onSearch={onSearch}
          onReset={onReset}
        />
      </section>
      <div
        ref={splitRef}
        className={`po-board-split inspection-split lot-status-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <HistoryResults
          onTotalChange={setListTotal}
          collapse={listCollapse}
          filters={filters}
          page={page}
          offsetMinutes={offsetMinutes}
          statusOptions={toCodeOptions(lotStatuses.data?.items)}
          appUserName={appUserName}
          onPageChange={onPageChange}
          selectedKey={selected?.key ?? null}
          /* 고른 줄을 다시 누르면 선택을 푼다(사용자 2026-11-02). */
          onSelectEntry={(entry) =>
            setSelected((current) => (current?.key === entry.key ? null : entry))
          }
          statusFilter={statusFilter}
        />
        <PaneSplitter
          label={hubText.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={listCollapse}
        />
        {layout.orientation === 'column' && (
          <PaneHeightSplitter
            label={hubText.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={listCollapse}
          />
        )}
        <section
          className="pane lot-status-pane lot-status-detail-dialog"
          aria-label={t.detail.title}
        >
          {selected === null ? (
            <>
              <EmptyState
                size="sm"
                icon={<PaneEmptyIcon name="layers" />}
                title={t.detail.pick}
                description={t.detail.pickHint}
              />
            </>
          ) : (
            <HistoryLotDetail
              key={selected.lotId}
              lotId={selected.lotId}
              statusOptions={toCodeOptions(lotStatuses.data?.items)}
            />
          )}
        </section>
      </div>
    </div>
  );
};

/**
 * `fixedMode` 를 주면 그 방식만 보이고 방식 단추를 두지 않는다 — 「LOT 현황」·「LOT 변경 이력」을 탭 묶음의 두 탭으로
 * 나눴다(사용자 2026-10-30). 주지 않으면(묶음 밖 등) 종전처럼 주소의 방식을 따르고 단추로 바꾼다.
 */
export const LotStatusHistoryScreen = ({ fixedMode }: { fixedMode?: ScreenMode } = {}) => {
  const hub = usePageHub();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = fixedMode ?? readMode(searchParams);
  const filters = useMemo(() => readLotFilters(searchParams), [searchParams]);
  const historyFilters = useMemo(() => readHistoryFilters(searchParams), [searchParams]);
  const page = readLotPage(searchParams);
  const pageSize = readLotPageSize(searchParams);
  const historyPage = readHistoryPage(searchParams);
  const selectedLotId = readSelectedLotId(searchParams);

  const apply = (next: LotFilters): void => {
    setSearchParams((current) => toAppliedLotSearchParams(current, next, 1));
  };
  const changePage = (nextPage: number): void => {
    setSearchParams((current) => toAppliedLotSearchParams(current, filters, nextPage));
  };
  const changeSort = (sort: LotStatusSort): void => {
    setSearchParams((current) => toAppliedLotSearchParams(current, { ...filters, sort }, 1));
  };
  /* 방식을 바꾸면 단추가 다른 카드에 다시 서서 초점을 잃는다 — 바꾼 직후 한 번만 고른 단추로 돌린다(헤더 점검 #210). */
  const [focusModeSwitch, setFocusModeSwitch] = useState<ScreenMode | null>(null);
  const changeMode = (next: ScreenMode): void => {
    setFocusModeSwitch(next);
    setSearchParams((current) => toModeSearchParams(current, next));
  };
  const modeSwitch =
    fixedMode !== undefined ? null : (
      <ModeSwitch
        mode={mode}
        onChange={changeMode}
        focusOnMount={focusModeSwitch}
        onFocused={() => setFocusModeSwitch(null)}
      />
    );
  const applyHistory = (next: HistoryFilters): void => {
    setSearchParams((current) => toAppliedHistorySearchParams(current, next, 1));
  };
  const changeHistoryPage = (nextPage: number): void => {
    setSearchParams((current) => toAppliedHistorySearchParams(current, historyFilters, nextPage));
  };

  const content =
    mode === 'lot' ? (
      <LotMode
        modeSwitch={modeSwitch}
        filters={filters}
        page={page}
        selectedLotId={selectedLotId}
        onSearch={apply}
        onReset={() => apply(EMPTY_LOT_FILTERS)}
        onSortChange={changeSort}
        onPageChange={changePage}
        pageSize={pageSize}
        onPageSizeChange={(size) => setSearchParams((current) => withLotPageSize(current, size))}
        /* 고른 줄을 다시 누르면 선택을 푼다. */
        onSelectLot={(lotId) =>
          setSearchParams((current) =>
            withSelectedLot(current, lotId === selectedLotId ? null : lotId),
          )
        }
      />
    ) : (
      <HistoryMode
        modeSwitch={modeSwitch}
        filters={historyFilters}
        page={historyPage}
        onSearch={applyHistory}
        onReset={() => applyHistory(EMPTY_HISTORY_FILTERS)}
        onPageChange={changeHistoryPage}
      />
    );

  return (
    <>
      {/* 탭 묶음 안이면 탭 막대가 화면 이름을 말한다 — 경로·제목을 세우지 않는다(omf-all-around#210). */}
      {hub === null && (
        <PageHeader
          title={t.title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      {content}
    </>
  );
};
