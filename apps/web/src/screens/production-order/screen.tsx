import { displayErpOrderNo } from './types';
import { CreateInternalOrderDialog } from './internal-order-dialog';
/**
 * W-02-01 작업지시 목록 작업함
 * 유형: T-W-C 처리형 (작업함: ProductionOrderScreen, 처리 화면: ProductionOrderProcessScreen)
 * 처리 상태 선택 칸, 건수, 행 칩은 서버 칩 판정(`worklistState`) 하나로 거르고 센다(C-17). 막힌 까닭은 사유 칩이 말한다.
 * 이탈: C-12 기간 칸의 「시작일부터」 적용은 DS 기간 선택이 지원하지 않아 미구현.
 */
import {
  AlertBanner,
  Breadcrumb,
  Button,
  EmptyState,
  SkeletonText,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { formatShortDate } from '../../patterns/date-display';
import { FitLine } from '../../patterns/fit-line';
import { BulkResult, type BulkResultFilter } from '../../patterns/bulk-result';
import { PageNav } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import { SelectableTable } from '../../patterns/selectable-table';
import { useSession } from '../../patterns/session';
import { useMasterDataPlant, useOnMasterDataPlantChange } from '../../patterns/master-data-plant';
import { usePlantOptions, type DataScope } from '../dashboard/lookups';
import { ErpRefreshButton } from '../erp-inbound/erp-refresh-button';
import { useWorklistBulk, type BulkKind, type BulkTarget } from './bulk-actions';
import { ForbiddenNotice, isForbidden } from './forbidden-notice';
import { WorklistBulkDialog } from './bulk-dialog';
import { useItemTypeNameOf } from './code-names';
import { useItemCodeNames } from './item-lookups';
import { useUomReferenceLookup } from './reference-lookups';
import type { ProductionOrderFact } from './types';
import {
  DEFAULT_WORKLIST_FILTERS,
  processPath,
  readWorklistFilters,
  rememberWorklistSearch,
  toWorklistSearchParams,
} from './worklist-filters';
import { useFitToViewport } from '../../patterns/po-board';
import { WorklistFilterBar } from './worklist-filter-bar';
import { deriveWorklistState, type WorklistDerived } from './worklist-model';
import {
  useWorklist,
  useWorklistCount,
  worklistKeys,
  type WorklistFilters,
} from './worklist-queries';
import { ProcessStateChip } from './worklist-chips';

const t = messages.erpWorkOrderFlow;

const NO_SCOPES: readonly DataScope[] = [];

/** 조회 조건 칸(번호, 계획 시작일, 품목, 고른 공장)에 값이 있는가. 처리 상태와 정해진 공장은 조건으로 치지 않는다. */
const hasSearchConditions = (filters: WorklistFilters): boolean =>
  filters.q !== '' ||
  filters.plannedFrom !== '' ||
  filters.plannedTo !== '' ||
  filters.item !== '' ||
  filters.plant !== '';

const quantity = (value: number): string =>
  new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 6 }).format(value);

export interface WorklistRow {
  fact: ProductionOrderFact;
  derived: WorklistDerived;
  uom: string;
  itemCode: string;
  itemName: string;
  /** 품목 유형 이름(제품 · 반제품). 품목을 아직 못 받았으면 빈 값. */
  itemType: string;
}

export interface ProductionOrderScreenProps {
  /** 권한 안내가 가리킬 메뉴 경로(「시스템 관리 › 사용자·역할·권한」). 라우트가 사이드바 이름으로 넘긴다. */
  permissionMenuPath?: string | null;
  /**
   * 여러 건 고르기. 기본은 숨김이다(사용자 지시 2026-12-02 「제조오더 목록에서 여러 건 체크박스로 선택하지 못하도록
   * 막기(숨김 처리)」). 숨기면 체크박스 열과 고른 건에 거는 일괄 단추(생산계획 편성 · 자동 전개 · 일괄 배포)가 함께 사라지고,
   * 행을 눌러 한 건씩 처리한다. 되살릴 때는 라우트가 `true` 를 넘긴다.
   */
  multiSelect?: boolean;
}

export const ProductionOrderScreen = ({
  permissionMenuPath = null,
  multiSelect = false,
}: ProductionOrderScreenProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const filters = useMemo(() => readWorklistFilters(searchParams), [searchParams]);
  const { session } = useSession();
  const plants = usePlantOptions(session?.scopes ?? NO_SCOPES, true);
  /* 범위 안 공장이 하나뿐이면 그 공장으로 정해지고 바꿀 수 없다. 주소에는 남기지 않는다. 범위가 없거나 여럿이면 고른다. */
  const lockedPlant =
    (session?.scopes ?? NO_SCOPES).length > 0 && plants.entries.length === 1
      ? plants.entries[0]?.value
      : undefined;
  /*
   * 위 줄에서 고른 사업부(OA = PL13 · 부품 = PL11)의 공장 것만 보인다(사용자 지시 2026-12-09 「OA 를 골라도 부품사업부
   * 계획이 보임」). 사업부를 정하는 동안은 조회를 미뤄 다른 사업부 것이 잠깐 보이지 않게 한다.
   */
  const unitPlant = useMasterDataPlant(filters.plant);
  const plant = lockedPlant ?? (unitPlant.plantIds === null ? filters.plant : unitPlant.plantId);
  const ready = !unitPlant.isChecking;
  const list = useWorklist({ ...filters, plant }, ready);
  const actionRequiredCount = useWorklistCount('ACTION_REQUIRED', plant, filters, ready);
  const releasePendingCount = useWorklistCount('RELEASE_PENDING', plant, filters, ready);
  const allCount = useWorklistCount('ALL', plant, filters, ready);
  const beforePlanCount = useWorklistCount('BEFORE_PLAN', plant, filters, ready);
  const releasedCount = useWorklistCount('RELEASED', plant, filters, ready);
  const cancelledCount = useWorklistCount('CANCELLED', plant, filters, ready);
  const stateFilters = [
    { state: 'ALL' as const, name: t.counts.allName, count: allCount.data },
    { state: 'BEFORE_PLAN' as const, name: t.status.BEFORE_PLAN, count: beforePlanCount.data },
    {
      state: 'ACTION_REQUIRED' as const,
      name: t.status.ACTION_REQUIRED,
      count: actionRequiredCount.data,
    },
    {
      state: 'RELEASE_PENDING' as const,
      name: t.status.RELEASE_PENDING,
      count: releasePendingCount.data,
    },
    { state: 'RELEASED' as const, name: t.status.RELEASED, count: releasedCount.data },
    { state: 'CANCELLED' as const, name: t.status.CANCELLED, count: cancelledCount.data },
  ];
  const uoms = useUomReferenceLookup();
  const bulk = useWorklistBulk();
  const [checked, setChecked] = useState<string[]>([]);
  const [dialog, setDialog] = useState<{ kind: BulkKind; targets: BulkTarget[] } | null>(null);
  const [createInternalOpen, setCreateInternalOpen] = useState(false);
  const [resultFilter, setResultFilter] = useState<BulkResultFilter>(null);
  /* 실행 당시의 행. 결과로 목록을 좁힐 때 다음 조회에서 빠진 건도 보이게 한다(C-18). */
  const [runRows, setRunRows] = useState<WorklistRow[]>([]);
  const bulkReasonId = useId();

  const facts = list.data?.items ?? [];
  const itemTypeNameOf = useItemTypeNameOf();
  const itemNames = useItemCodeNames(facts.map((fact) => fact.itemId));
  const outcomes = new Map((bulk.run?.outcomes ?? []).map((item) => [item.id, item]));
  const toRow = (fact: ProductionOrderFact): WorklistRow => {
    const item = itemNames.get(fact.itemId);
    const uom = uoms.entries.find((option) => option.value === String(fact.uomId))?.label ?? '';
    return {
      fact,
      derived: deriveWorklistState(fact),
      uom,
      itemCode: item?.itemCode ?? '',
      itemName: item?.itemName ?? '',
      itemType: item === undefined ? '' : itemTypeNameOf(item.itemTypeCode),
    };
  };
  const liveRows = facts.map(toRow);
  const showingResultRows = resultFilter !== null;
  /*
   * 목록 상자는 창 아래 끝에서 멈추고 줄은 상자 안에서 구른다(사용자 지시 2026-12-05 — 다른 화면과 같게). 고르기 줄 ·
   * 배포 결과 줄이 생기거나 없어지면 상자 윗변이 바뀌어 다시 잰다.
   */
  const { splitRef: listPaneRef, aboveRef: filterPaneRef } = useFitToViewport(
    `${String(multiSelect)}-${String(checked.length > 0)}-${String(showingResultRows)}`,
  );
  const activeResultFilter = resultFilter;
  const rows =
    resultFilter === null
      ? liveRows
      : runRows
          .filter(
            (row) => outcomes.get(String(row.fact.productionOrderId))?.status === resultFilter,
          )
          .map(
            (row) =>
              liveRows.find((live) => live.fact.productionOrderId === row.fact.productionOrderId) ??
              row,
          );

  const apply = (next: WorklistFilters) => {
    bulk.clear();
    setResultFilter(null);
    setChecked([]);
    /* 정해진 공장(계정 범위 · 사업부)은 주소에 남기지 않는다 — 사업부를 바꾸면 그 사업부 공장으로 다시 정해진다. */
    const params = toWorklistSearchParams(
      lockedPlant === undefined && unitPlant.plantIds === null ? next : { ...next, plant: '' },
    );
    rememberWorklistSearch(params);
    setSearchParams(params);
  };
  /* 사업부를 바꾸면 첫 쪽부터, 다른 사업부에서 고른 품목 · 체크는 푼다. */
  useOnMasterDataPlantChange(unitPlant, () => apply({ ...filters, plant: '', item: '', page: 1 }));
  const checkedRows = liveRows.filter((row) =>
    checked.includes(String(row.fact.productionOrderId)),
  );
  const targets: BulkTarget[] = checkedRows.map((row) => ({
    productionOrderId: row.fact.productionOrderId,
    productionOrderNo: row.fact.productionOrderNo,
    displayNumber: displayErpOrderNo(row.fact),
    plantId: row.fact.plantId,
  }));
  /* 두 일괄 동작이 같은 사유로 잠긴다. 사유는 버튼 아래 한 줄로 보이고 두 버튼이 함께 가리킨다(C-4). */
  const bulkReason = bulk.isRunning
    ? t.bulk.reasons.running
    : targets.length === 0
      ? t.bulk.reasons.noneChecked
      : null;

  const hasPlanQuantities = facts.some(
    (fact) =>
      fact.confirmedPlanQty !== undefined ||
      fact.draftPlanQty !== undefined ||
      fact.remainingQty !== undefined,
  );

  /* 계획 시작일이 맨 앞 열이다(사용자 지시 2026-12-02) — 정렬도 이 열 머리에서 한다. */
  const columns: Column<WorklistRow>[] = [
    {
      key: 'plannedStartDate',
      header: t.list.columns.plannedStartDate,
      /* 값은 가운데(사용자 지시 2026-12-03). */
      align: 'center',
      /* 정렬은 이 열 머리를 눌러 바꾼다(사용자 지시 2026-12-02) — 오래된순 ↔ 최신순, 서버가 줄 세운다. */
      sortable: true,
      /* 표기는 YY.MM.DD(사용자 지시 2026-12-03) — 기계 값은 dateTime 에 그대로 둔다. */
      render: (row) =>
        row.fact.plannedStartDate ? (
          <time className="nowrap-cell mes-order-date" dateTime={row.fact.plannedStartDate}>
            {formatShortDate(row.fact.plannedStartDate)}
          </time>
        ) : (
          '—'
        ),
    },
    {
      key: 'orderNo',
      header: t.list.columns.orderNo,
      render: (row) => (
        <div className="mes-order-number">
          <span className="nowrap-cell mono-cell">{displayErpOrderNo(row.fact)}</span>
          {row.fact.isMesInternal && <small className="field-note">MES 직접 등록</small>}
        </div>
      ),
    },
    {
      key: 'itemCode',
      header: t.list.columns.itemCode,
      render: (row) => <FitLine className="erp-wo-item-code" text={row.itemCode} />,
    },
    {
      key: 'itemName',
      header: t.list.columns.itemName,
      render: (row) => <FitLine className="erp-wo-item-name" text={row.itemName} />,
    },
    {
      key: 'itemType',
      header: t.list.columns.itemType,
      align: 'center',
      render: (row) => <span className="nowrap-cell">{row.itemType}</span>,
    },
    /* 단위는 품목 유형 바로 뒤 자기 열에 한 번 — 수량 칸은 값만(사용자 지시 2026-12-03). */
    {
      key: 'uom',
      header: t.list.columns.uom,
      render: (row) => <span className="nowrap-cell">{row.uom}</span>,
    },
    {
      key: 'orderQty',
      header: '생산 오더 수량',
      align: 'end',
      render: (row) => <span className="nowrap-cell">{quantity(row.fact.orderQty)}</span>,
    },
    /*
     * 편성 수량 = 편성 완료 + 편성 중(사용자 결정 2026-12-03 「편성 수량 하나로 합치기」) — 서버 남은 수량이 둘을 함께 빼므로
     * 「생산 오더 = 편성 + 남은」이 늘 맞는다. 처리 화면 위 수량 칸과 같은 낱말. 편성 중인 건은 처리 상태가 「조치 필요」다.
     */
    {
      key: 'planQty',
      header: t.list.columns.planQty,
      align: 'end',
      render: (row) => {
        const parts = [row.fact.confirmedPlanQty, row.fact.draftPlanQty].filter(
          (value): value is number => typeof value === 'number',
        );
        return (
          <span className="nowrap-cell">
            {parts.length === 0 ? '—' : quantity(parts.reduce((sum, value) => sum + value, 0))}
          </span>
        );
      },
    },
    {
      key: 'remainingQty',
      header: t.list.columns.remainingQty,
      align: 'end',
      render: (row) => (
        <span className="nowrap-cell">
          {typeof row.fact.remainingQty === 'number' ? quantity(row.fact.remainingQty) : '—'}
        </span>
      ),
    },
    {
      key: 'dueDate',
      header: t.list.columns.dueDate,
      align: 'center',
      render: (row) =>
        row.fact.dueDate ? (
          <time className="nowrap-cell mes-order-date" dateTime={row.fact.dueDate}>
            {row.fact.dueDate}
          </time>
        ) : (
          '—'
        ),
    },
    {
      key: 'pending',
      header: t.list.columns.pendingWorkOrders,
      align: 'end',
      render: (row) =>
        row.fact.releasePendingWorkOrderCount === null || row.fact.liveWorkOrderCount === null ? (
          ''
        ) : (
          <span className="nowrap-cell">
            {t.list.pendingWorkOrders(
              row.fact.releasePendingWorkOrderCount,
              row.fact.liveWorkOrderCount,
            )}
          </span>
        ),
    },
    {
      key: 'status',
      header: t.list.columns.status,
      /* 값은 가운데(사용자 지시 2026-12-03). */
      align: 'center',
      /* 일괄 동작 결과를 여기 대신 보이면 오더의 실제 상태(예: 조치 필요)가 가려진다. 건별 결과와 사유는 결과 영역(C-18)이 보인다. */
      render: (row) => <ProcessStateChip state={row.derived.state} />,
    },
    /* 「필요한 조치」 열은 뺐다(사용자 지시 2026-12-03) — 까닭은 처리 화면에서 본다. */
    {
      key: 'open',
      width: '2rem',
      header: <span className="visually-hidden">{t.list.columns.open}</span>,
      align: 'end',
      render: () => (
        <span className="row-chevron" aria-hidden="true">
          ›
        </span>
      ),
    },
  ];

  return (
    <>
      {/*
       * 탐색 경로만 두고 큰 제목은 세우지 않는다(사용자 지시 2026-11-27 「작업계획 타이틀 제거」 · 「크럼블은 놔둬야지」).
       * `PageHeader` 는 제목이 필수라 쓰지 않고 경로를 그대로 둔다 — 머리 안에서도 경로는 블록 하나라 모양이 같다.
       */}
      <div className="section-heading-row production-order-heading">
        <Breadcrumb
          items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
          aria-label={messages.common.shell.breadcrumb}
        />
        {/* 목록 제목 줄이 없는 화면이라 경로 줄 오른쪽에 둔다(W/O 진행현황의 갱신과 같은 자리). */}
        <ErpRefreshButton target="productionOrder" reloadKey={worklistKeys.all} />
      </div>
      {createInternalOpen && (
        <CreateInternalOrderDialog
          plants={
            session?.scopes.length && !plants.truncated
              ? plants.entries.filter(
                  (entry) =>
                    entry.isActive !== false &&
                    (unitPlant.plantIds === null || unitPlant.plantIds.has(Number(entry.value))),
                )
              : []
          }
          plantUnavailableMessage={
            plants.isLoading
              ? '담당 공장을 확인하고 있습니다.'
              : plants.isError
                ? '담당 공장을 불러오지 못했습니다. 다시 조회해 주세요.'
                : '담당 공장이 지정된 계정으로 로그인해야 생산 오더를 등록할 수 있습니다.'
          }
          onClose={() => setCreateInternalOpen(false)}
          onCreated={(orderNo) => {
            rememberWorklistSearch(searchParams);
            void navigate(processPath(orderNo));
          }}
        />
      )}
      <section
        ref={filterPaneRef}
        className="pane erp-wo-filter-pane filter-field-surface"
        aria-label={t.filters.pane}
      >
        <WorklistFilterBar
          applied={{ ...filters, plant }}
          /* 처리 상태 선택지는 이름만 — 이름 뒤 건수는 달지 않는다(사용자 지시 2026-12-05). */
          stateOptions={stateFilters.map((entry) => ({ value: entry.state, label: entry.name }))}
          plantLocked={lockedPlant !== undefined}
          itemPlantId={unitPlant.plantIds === null ? '' : unitPlant.plantId}
          onCreateInternal={() => setCreateInternalOpen(true)}
          onSearch={(draft) => apply({ ...filters, ...draft, page: 1 })}
          onReset={() => apply({ ...DEFAULT_WORKLIST_FILTERS, order: filters.order })}
        />
      </section>
      {bulk.run?.kind === 'release' && (
        <BulkResult
          title={t.bulk.resultTitle.release}
          itemName={t.bulk.itemName}
          outcomes={bulk.run.outcomes}
          filter={resultFilter}
          onFilterChange={setResultFilter}
          onClose={() => {
            bulk.clear();
            setResultFilter(null);
          }}
        />
      )}
      {/*
       * 계획 시작일 정렬 단추는 걷었다 — 표의 「계획 시작일」 머리를 눌러 바꾼다(사용자 지시 2026-12-02). 여러 건 고르기를
       * 숨기면 이 줄은 비므로 그리지 않는다.
       */}
      {multiSelect && (
        <section className="erp-wo-selection-toolbar" aria-label={t.bulk.selectionActions}>
          <div className="erp-wo-selection-lead">
            <div className="erp-wo-selection-info" id={bulkReasonId}>
              <strong>{t.bulk.selected(checkedRows.length)}</strong>
              {bulk.isRunning && <p>{bulkReason}</p>}
            </div>
          </div>
          <div className="erp-wo-bulk-actions">
            <div className="erp-wo-action-choice">
              <Button
                aria-describedby={bulkReasonId}
                disabled={bulkReason !== null}
                onClick={() => {
                  const first = checkedRows[0];
                  if (!first) return;
                  rememberWorklistSearch(searchParams);
                  const params = new URLSearchParams({
                    orders: checkedRows.map((row) => row.fact.productionOrderNo).join(','),
                  });
                  void navigate(`${processPath(first.fact.productionOrderNo)}?${params}`);
                }}
              >
                {t.bulk.plan}
              </Button>
            </div>
            <div className="erp-wo-action-choice">
              <Button
                variant="outlined"
                title={t.bulk.releaseHelp}
                disabled={bulkReason !== null}
                loading={bulk.isRunning}
                aria-describedby={bulkReason === null ? undefined : bulkReasonId}
                onClick={() => setDialog({ kind: 'release', targets })}
              >
                {t.bulk.release}
              </Button>
            </div>
          </div>
        </section>
      )}
      <section ref={listPaneRef} className="pane erp-wo-list-pane" aria-label={t.list.pane}>
        {showingResultRows && (
          <div className="section-heading-row erp-wo-result-scope">
            <h2 className="section-title">
              일괄 배포 실행 대상 <span className="field-note">{rows.length}건</span>
            </h2>
            <Button
              size="sm"
              variant="outlined"
              onClick={() =>
                apply({
                  ...DEFAULT_WORKLIST_FILTERS,
                  plant: filters.plant,
                  order: filters.order,
                  state: 'ALL',
                  page: 1,
                })
              }
            >
              전체 목록으로 돌아가기
            </Button>
          </div>
        )}
        {list.isError && isForbidden(list.error) ? (
          <ForbiddenNotice menuPath={permissionMenuPath} />
        ) : list.isError ? (
          <AlertBanner
            variant="error"
            title={t.list.loadFailed}
            action={
              <Button size="sm" variant="outlined" onClick={() => void list.refetch()}>
                {messages.common.retry}
              </Button>
            }
          >
            {t.list.loadFailedDescription}
          </AlertBanner>
        ) : list.isPending ? (
          <div role="status" aria-label={t.list.loading}>
            <SkeletonText lines={5} />
          </div>
        ) : (
          <>
            <SelectableTable
              className="erp-wo-table"
              stickyLastColumn
              caption={<span className="visually-hidden">{t.list.caption}</span>}
              columns={columns.filter((column) =>
                hasPlanQuantities
                  ? !['dueDate', 'pending'].includes(column.key)
                  : !['planQty', 'remainingQty'].includes(column.key),
              )}
              rows={rows}
              getRowId={(row) => String(row.fact.productionOrderId)}
              /*
               * 계획 시작일 머리 — 누를 때마다 오래된순 ↔ 최신순(표의 「정렬 해제」는 처음 차례인 오래된순으로 돌린다).
               * 누르면 바로 걸리고 첫 쪽부터 다시 받는다.
               */
              sort={{
                key: 'plannedStartDate',
                direction: filters.order === 'newest' ? 'descending' : 'ascending',
              }}
              onSortChange={(next) =>
                apply({
                  ...filters,
                  order: next?.direction === 'descending' ? 'newest' : 'oldest',
                  page: 1,
                })
              }
              rowLabel={(row) => t.list.openRow(displayErpOrderNo(row.fact))}
              rowRole="link"
              onActivate={(row) => {
                rememberWorklistSearch(searchParams);
                void navigate(processPath(row.fact.productionOrderNo));
              }}
              {...(multiSelect
                ? {
                    checkLabel: (row: WorklistRow) => t.list.checkRow(displayErpOrderNo(row.fact)),
                    checkedIds: checked,
                    onCheckedChange: setChecked,
                  }
                : {})}
              empty={
                hasSearchConditions(filters) ? (
                  /* 조회 조건 때문에 비었으면 조건을 지우는 길을 둔다. 고른 처리 상태와 쪽 크기는 그대로다. */
                  <EmptyState
                    size="sm"
                    title={t.list.emptyTitle}
                    description={t.list.emptyDescription}
                    action={
                      <Button
                        size="sm"
                        variant="outlined"
                        onClick={() =>
                          apply({
                            ...DEFAULT_WORKLIST_FILTERS,
                            state: filters.state,
                            order: filters.order,
                            size: filters.size,
                          })
                        }
                      >
                        {messages.common.reset}
                      </Button>
                    }
                  />
                ) : (
                  <EmptyState
                    size="sm"
                    title={
                      filters.state === 'ACTION_REQUIRED'
                        ? t.list.emptyActionRequiredTitle
                        : t.list.emptyTitle
                    }
                    description={
                      filters.state === 'ACTION_REQUIRED'
                        ? t.list.emptyActionRequiredDescription
                        : undefined
                    }
                  />
                )
              }
            />
            {activeResultFilter === null && (
              <PageNav
                meta={list.data.page}
                onChangePage={(page) => apply({ ...filters, page })}
                onChangeSize={(size) => apply({ ...filters, size, page: 1 })}
              />
            )}
          </>
        )}
      </section>
      {dialog !== null && (
        <WorklistBulkDialog
          kind={dialog.kind}
          targets={dialog.targets}
          forecast={bulk.forecast}
          onCancel={() => setDialog(null)}
          onConfirm={(materials) => {
            const { kind, targets: chosen } = dialog;
            setDialog(null);
            setRunRows(checkedRows);
            setResultFilter(null);
            rememberWorklistSearch(searchParams);
            void bulk.start(kind, chosen, materials).then(() => setChecked([]));
          }}
        />
      )}
    </>
  );
};
