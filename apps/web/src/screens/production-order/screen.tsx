import { displayErpOrderNo } from './types';
import { CreateInternalOrderDialog } from './internal-order-dialog';
import { AutoPlanHelp } from './auto-plan-help';
import { AUTO_PLAN_RESULT_PATH } from './auto-plan-result-page';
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
  Icon,
  SkeletonText,
  type Column,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useId, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';

import { FitLine } from '../../patterns/fit-line';
import { BulkResult, type BulkResultFilter } from '../../patterns/bulk-result';
import { PopoverButton } from '../../patterns/popover-button';
import { PageNav } from '../../patterns/page-nav';
import { Select } from '../../patterns/select';
import { SelectableTable } from '../../patterns/selectable-table';
import { useSession } from '../../patterns/session';
import { usePlantOptions, type DataScope } from '../dashboard/lookups';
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
import { WorklistFilterBar } from './worklist-filter-bar';
import { deriveWorklistState, type WorklistDerived } from './worklist-model';
import { useWorklist, useWorklistCount, type WorklistFilters } from './worklist-queries';
import { ProcessStateChip, ReasonChips } from './worklist-chips';

const t = messages.erpWorkOrderFlow;

const NO_SCOPES: readonly DataScope[] = [];

/** 조회 조건 칸(번호, 납기, 품목, 고른 공장)에 값이 있는가. 처리 상태와 정해진 공장은 조건으로 치지 않는다. */
const hasSearchConditions = (filters: WorklistFilters): boolean =>
  filters.q !== '' ||
  filters.dueFrom !== '' ||
  filters.dueTo !== '' ||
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
  qtyLabel: string;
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
  const plant = lockedPlant ?? filters.plant;
  const list = useWorklist({ ...filters, plant });
  const actionRequiredCount = useWorklistCount('ACTION_REQUIRED', plant, filters);
  const releasePendingCount = useWorklistCount('RELEASE_PENDING', plant, filters);
  const allCount = useWorklistCount('ALL', plant, filters);
  const beforePlanCount = useWorklistCount('BEFORE_PLAN', plant, filters);
  const releasedCount = useWorklistCount('RELEASED', plant, filters);
  const cancelledCount = useWorklistCount('CANCELLED', plant, filters);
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
  const [autoPlanHelpOpen, setAutoPlanHelpOpen] = useState(false);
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
      qtyLabel: `${quantity(fact.orderQty)} ${uom}`.trim(),
    };
  };
  const liveRows = facts.map(toRow);
  const showingResultRows = resultFilter !== null;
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
    const params = toWorklistSearchParams(
      lockedPlant === undefined ? next : { ...next, plant: '' },
    );
    rememberWorklistSearch(params);
    setSearchParams(params);
  };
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

  const columns: Column<WorklistRow>[] = [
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
      render: (row) => <span className="nowrap-cell">{row.itemType}</span>,
    },
    {
      key: 'orderQty',
      header: '생산 오더 수량',
      align: 'end',
      render: (row) => <span className="nowrap-cell">{row.qtyLabel}</span>,
    },
    ...(['confirmedPlanQty', 'draftPlanQty', 'remainingQty'] as const).map(
      (key): Column<WorklistRow> => ({
        key,
        header: t.list.columns[key],
        align: 'end',
        render: (row) => (
          <span className="nowrap-cell">
            {typeof row.fact[key] === 'number' ? quantity(row.fact[key] as number) : '—'}
          </span>
        ),
      }),
    ),
    {
      key: 'plannedStartDate',
      header: t.list.columns.plannedStartDate,
      render: (row) =>
        row.fact.plannedStartDate ? (
          <time className="nowrap-cell mes-order-date" dateTime={row.fact.plannedStartDate}>
            {row.fact.plannedStartDate}
          </time>
        ) : (
          '—'
        ),
    },
    {
      key: 'dueDate',
      header: t.list.columns.dueDate,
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
      /* 일괄 동작 결과를 여기 대신 보이면 오더의 실제 상태(예: 조치 필요)가 가려진다. 건별 결과와 사유는 결과 영역(C-18)이 보인다. */
      render: (row) => <ProcessStateChip state={row.derived.state} />,
    },
    {
      key: 'reasons',
      header: t.list.columns.reasons,
      render: (row) => (
        <ReasonChips
          reasons={row.derived.reasons}
          detail={{
            orderQty: quantity(row.fact.orderQty),
            uom: row.uom,
          }}
        />
      ),
    },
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
      <div className="section-heading-row">
      <Breadcrumb
        items={[{ label: t.breadcrumbRoot }, { label: t.title }]}
        aria-label={messages.common.shell.breadcrumb}
      />
          <PopoverButton
            className="production-order-more"
            trigger={
              <>
                더보기 <Icon name="expand_more" size={16} aria-hidden />
              </>
            }
          >
            {(close) => (
              <Button
                variant="text"
                onClick={() => {
                  close();
                  setCreateInternalOpen(true);
                }}
              >
                생산 오더 직접 등록
              </Button>
            )}
          </PopoverButton>
      </div>
      {createInternalOpen && (
        <CreateInternalOrderDialog
          plants={session?.scopes.length && !plants.truncated ? plants.entries.filter((entry) => entry.isActive !== false) : []}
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
      <section className="pane erp-wo-filter-pane filter-field-surface" aria-label={t.filters.pane}>
        <WorklistFilterBar
          applied={{ ...filters, plant }}
          stateOptions={stateFilters.map((entry) => ({
            value: entry.state,
            label:
              entry.count === undefined ? entry.name : `${entry.name} ${quantity(entry.count)}건`,
          }))}
          plantOptions={plants.entries.map(({ value, label }) => ({ value, label }))}
          plantLocked={lockedPlant !== undefined}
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
      <section className="erp-wo-selection-toolbar" aria-label={t.bulk.selectionActions}>
        <div className="erp-wo-selection-lead">
          {multiSelect && (
            <div className="erp-wo-selection-info" id={bulkReasonId}>
              <strong>{t.bulk.selected(checkedRows.length)}</strong>
              {bulk.isRunning && <p>{bulkReason}</p>}
            </div>
          )}
          {/*
           * 계획 시작일 정렬 — 누를 때마다 오래된순 ↔ 최신순, 보이는 글자가 지금 차례다(사용자 지시 2026-11-27
           * 「토글 형태로」). 알림센터 정렬 단추와 같은 모양이다. 누르면 바로 걸리고 첫 쪽부터 다시 받는다.
           */}
          <Button
            variant="outlined"
            size="sm"
            className="erp-wo-list-order-button"
            aria-label={`${t.list.order.label}: ${
              filters.order === 'newest' ? t.list.order.newest : t.list.order.oldest
            }`}
            leadingIcon={<Icon name="swap_vert" size={16} />}
            onClick={() =>
              apply({
                ...filters,
                order: filters.order === 'newest' ? 'oldest' : 'newest',
                page: 1,
              })
            }
          >
            {filters.order === 'newest' ? t.list.order.newest : t.list.order.oldest}
          </Button>
        </div>
        {multiSelect && (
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
              <div className="erp-wo-auto-plan-help-actions">
                <Button
                  variant="outlined"
                  title={t.bulk.autoPlanHelp}
                  disabled={bulkReason !== null}
                  aria-describedby={bulkReason === null ? undefined : bulkReasonId}
                  onClick={() => {
                    setChecked([]);
                    rememberWorklistSearch(searchParams);
                    void navigate(
                      `${AUTO_PLAN_RESULT_PATH}?ids=${targets.map((target) => target.productionOrderId).join(',')}`,
                    );
                  }}
                >
                  {t.bulk.autoPlan}
                </Button>
                <Button
                  size="sm"
                  variant="text"
                  className="erp-wo-distribution-help-trigger"
                  aria-label="생산계획 자동 전개 도움말"
                  aria-haspopup="dialog"
                  onClick={() => setAutoPlanHelpOpen(true)}
                >
                  ?
                </Button>
              </div>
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
        )}
      </section>
      <section className="pane erp-wo-list-pane" aria-label={t.list.pane}>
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
                  ? !['dueDate', 'itemCode', 'pending'].includes(column.key)
                  : !['confirmedPlanQty', 'draftPlanQty', 'remainingQty'].includes(column.key),
              )}
              rows={rows}
              getRowId={(row) => String(row.fact.productionOrderId)}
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
      {autoPlanHelpOpen && <AutoPlanHelp onClose={() => setAutoPlanHelpOpen(false)} />}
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
            void bulk.start(kind, chosen, materials).then(() => {
              setChecked([]);
              if (kind === 'autoPlan') void navigate(AUTO_PLAN_RESULT_PATH);
            });
          }}
        />
      )}
    </>
  );
};
