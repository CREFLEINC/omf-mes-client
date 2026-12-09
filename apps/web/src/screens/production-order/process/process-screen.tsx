import { displayErpOrderNo } from '../types';
import { OrderPlanUnconfirm } from './order-plan-unconfirm';
import { InternalOrderLinkDialog } from '../internal-order-dialog';
import { ReleaseMaterials, materialCheckOf, useReleaseMaterials } from './release-materials';
import {
  isPastPlanningDate,
  pastPlanningDateMessage,
  pastUnreleasedPlans,
  validatePlanningDraft,
} from './planning-date-policy';
import { ReleaseResult } from './release-result';
import type { ReleaseAttempt } from '../release-runner';
import { PlanAddDialog } from './plan-add-dialog';
import { planQuantities } from './plan-quantities';
import { WorkOrderOverview } from './work-order-overview';
/**
 * W-02-01 작업지시 목록 처리 화면 (W-02-02 W/O 전개와 편성, W-02-03 4M 자원배정, W-02-04 W/O 확정과 배포를 단계로 합침)
 * 유형: T-W-C 처리형 (작업함: ProductionOrderScreen, 처리 화면: ProductionOrderProcessScreen)
 * 이탈: C-17 「자동」 표시 없음(배정 출처 칸 계약 대기, omf-all-around#129).
 *       C-12 BOM·Routing 단계의 BOM, Routing 개정은 그 품목의 개정 목록이라 Select다(구성안 C-20 표).
 *       T-W-C 4M 편집 영역은 위치 묶음을 펼치면(라인에 기본 위치가 없을 때) 1280×800에 들어가지 않아
 *       편집 영역 안에서만 스크롤하고 머리를 고정한다(높이가 모자랄 때 ②, 구성안 8장).
 */
import { AlertBanner, Button, Icon, SkeletonText, Tabs, useToast } from '@crefle/web-ui';
import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { manualPlanDefaults, recommendedPlanDate } from './manual-plan-defaults';
import { MultiOrderPlanning } from './multi-order-planning';

import { ActionBar } from '../../../patterns/action-bar';
import { useApiClient } from '../../../patterns/api-context';
import { SaveErrorBanner } from '../../../patterns/master';
import { josa } from '../../../patterns/josa';
import { plantToday } from '../../../patterns/plant-time';
import { PopoverButton } from '../../../patterns/popover-button';
import { useProductionOrderDetail } from '../queries';
import { ProcessPage, type ProcessStep } from '../../../patterns/process-page';
import { type ProductionPlanDraftField } from '../../production-plan/editor-model';
import { useProductionPlanEditorSession } from '../../production-plan/editor-session';
import {
  useBomReferenceQuery,
  useProductionLineReferenceQuery,
  useRoutingReferenceQuery,
} from '../../production-plan/reference-queries';
import { useRoutingOperations } from '../../routing/queries';
import { useProductionOrderCodeNames } from '../code-names';
import { useItemCodeNames } from '../item-lookups';
import { useUomReferenceLookup } from '../reference-lookups';
import { apiErrorText, invalidateFlow, releaseWorkOrder } from '../release-runner';
import { ForbiddenNotice, isForbidden } from '../forbidden-notice';
import { ProcessStateBadge, ReasonChips } from '../worklist-chips';
import { rememberedWorklistSearch, worklistPath } from '../worklist-filters';
import { deriveWorklistState, type ProcessStepKey } from '../worklist-model';
import { useProductionOrderByNumber, worklistKeys } from '../worklist-queries';
import type { ProductionOrderFact } from '../types';
import { AssignStep } from './assign-step';
import { automaticBomId, automaticRoutingId, MasterStep } from './master-step';
import { readableFinding } from './finding-text';
import { DiscardDialog, LeaveGuard } from './leave-guard';
import { deletePlan, runPlanStep } from './plan-runner';
import { PlanStep } from './plan-step';
import { lineShiftTakenMessage, slotHolderText, usePlanSlotConflicts } from './line-day-plans';
import { usePlanShifts } from './plan-shifts';
import { bottleneckCycle, cycleOperationsOf } from './segmented-distribution-model';
import {
  canEnter,
  firstOpenStep,
  formatQty,
  judgeAssign,
  judgeMaster,
  judgePlan,
  judgeRelease,
  STEP_KEYS,
  type StepJudgment,
} from './process-model';
import { useAllOrderWorkOrders, useUnreleasedWorkOrders, useWorkOrderReadiness } from './queries';
import {
  ReleaseStep,
  toReleaseFailures,
  toReleaseLines,
  readinessNotice,
  useDefaultLotSizes,
  useReleaseIssueDates,
  type ReadinessNotice,
  type ReleaseFailure,
} from './release-step';

const t = messages.erpWorkOrderFlow;
const tp = t.process;

type ScreenStep = ProcessStepKey | 'done';

const PLAN_FIELD_NAMES: Partial<Record<ProductionPlanDraftField, string>> = {
  planDate: tp.plan.columns.planDate,
  plannedQty: tp.plan.columns.plannedQty,
  plannedLineId: tp.plan.columns.line,
  plannedShiftId: tp.plan.columns.shift,
  bomId: tp.master.bom,
  routingId: tp.master.routing,
};
/** 계획 편집 영역에 칸이 없는 BOM·Routing 칸 */
const MASTER_FIELD_KIND: Partial<Record<ProductionPlanDraftField, 'bom' | 'routing'>> = {
  bomId: 'bom',
  routingId: 'routing',
};
const masterUnsetText = (kind: 'bom' | 'routing', plan: string): string =>
  kind === 'bom' ? tp.remaining.planBomMissing(plan) : tp.remaining.planRoutingMissing(plan);

export const ProcessWorkspace = ({
  order,
  initialStep,
  onDirtyChange,
  onStepChange,
}: {
  order: ProductionOrderFact;
  initialStep?: ProcessStepKey;
  onDirtyChange?: (dirty: boolean) => void;
  onStepChange?: (step: ProcessStepKey) => void;
}) => {
  const assignActionTargetId = useId();
  const navigate = useNavigate();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { client } = useApiClient();
  const remainingId = useId();
  const codeNames = useProductionOrderCodeNames();
  const uoms = useUomReferenceLookup();
  const uomLabelOf = (uomId: number) =>
    uoms.entries.find((entry) => entry.value === String(uomId))?.label ?? '';
  const item = useItemCodeNames([order.itemId]).get(order.itemId);
  const stepName = (key: ProcessStepKey) => tp.steps[key];

  /* BOM·Routing */
  const boms = useBomReferenceQuery(order.itemId);
  const lines = useProductionLineReferenceQuery(order.plantId);
  const editor = useProductionPlanEditorSession(order.productionOrderId);
  const allWorkOrders = useAllOrderWorkOrders(order.productionOrderId);
  /*
   * 배포 결과(완료 화면)의 작업지시 — 취소된 것은 뺀다. 편성을 고치며 취소된 W/O 까지 넣으면 만든 7건이 26건으로 보였다
   * (사용자 지시 2026-12-03).
   */
  const liveWorkOrders = (allWorkOrders.data ?? []).filter(
    (work) => work.statusCode !== 'CANCELLED',
  );
  /* 배포 작업지시 목록에 보이는 차례(작업일 정렬) — 아래 이전 · 다음 이동과 배포 완료 내역의 고른 작업지시가 따른다. */
  const [releaseListOrder, setReleaseListOrder] = useState<readonly number[]>([]);
  const releaseListRank = new Map(releaseListOrder.map((id, index) => [id, index]));
  const inReleaseListOrder = <T extends { workOrderId: number }>(rows: readonly T[]): T[] =>
    rows
      .slice()
      .sort(
        (left, right) =>
          (releaseListRank.get(left.workOrderId) ?? Number.MAX_SAFE_INTEGER) -
          (releaseListRank.get(right.workOrderId) ?? Number.MAX_SAFE_INTEGER),
      );
  const [distributionDirty, setDistributionDirty] = useState(false);
  const planFacts = editor.plans.data?.items ?? [];
  const confirmedPlans = planFacts.filter((plan) => plan.confirmedAt !== null);
  /*
   * 확정 계획량. 서버 값(`confirmedPlanQty`)은 W/O 가 모두 취소된 확정 계획을 뺀다 — 목록의 「남은 수량 계획 필요」와
   * 생산계획 단계의 남은 수량이 이 값이다. 단계 판정과 요약도 같은 값을 써야 「완료」로 잘못 보이지 않는다.
   * 서버가 싣지 않을 때만 확정 계획을 더한다.
   */
  const confirmedQty =
    order.confirmedPlanQty ?? confirmedPlans.reduce((sum, entry) => sum + entry.plannedQty, 0);
  /*
   * 확정된 계획이 있으면 개정은 바꿀 수 없다. 그 계획이 쓰는 개정이 지금은 쓸 수 없는(작성중, 기간 밖) 개정이어도
   * 보여야 하므로, 이때는 쓸 수 있는 것만이 아니라 모든 개정을 받는다.
   */
  const fixedByPlan = confirmedPlans.length > 0;
  const routings = useRoutingReferenceQuery(order.itemId, !fixedByPlan);
  const planBom = confirmedPlans[0]?.bomId;
  const savedInternalBom = order.isMesInternal
    ? planFacts.find((entry) => entry.confirmedAt === null)?.bomId
    : undefined;
  const planRouting = confirmedPlans[0]?.routingId ?? planFacts[0]?.routingId;
  const [linkOpen, setLinkOpen] = useState(false);
  const [bomChoice, setBomChoice] = useState<string | null>(null);
  const [routingChoice, setRoutingChoice] = useState<string | null>(null);
  const bomItems = boms.data?.items ?? [];
  const routingItems = routings.data?.items ?? [];
  const validInternalBoms = order.isMesInternal
    ? bomItems.filter((bom) => {
        const today = plantToday();
        return (
          bom.statusCode === 'CONFIRMED' &&
          bom.effectiveFrom <= today &&
          (bom.effectiveTo === null || bom.effectiveTo >= today)
        );
      })
    : [];
  const draftBomId =
    bomChoice ??
    String(
      savedInternalBom ??
        automaticBomId(order.isMesInternal ? validInternalBoms : bomItems) ??
        (validInternalBoms.length === 1 ? (validInternalBoms[0]?.bomId ?? '') : ''),
    );
  const fallbackBom = planBom ?? (draftBomId === '' ? null : Number(draftBomId));
  const fallbackRouting = planRouting ?? automaticRoutingId(routingItems);
  const bomId = fallbackBom === undefined || fallbackBom === null ? '' : String(fallbackBom);
  const routingId =
    routingChoice ??
    (fallbackRouting === undefined || fallbackRouting === null ? '' : String(fallbackRouting));
  const operations = useRoutingOperations(routingId === '' ? null : Number(routingId));
  const cycleTime = operations.data && bottleneckCycle(operations.data.items);
  const master = judgeMaster(
    {
      loading: boms.isPending || routings.isPending,
      failed: boms.isError || routings.isError,
      bomCount: bomItems.length,
      routingCount: routingItems.length,
      bomSelected: bomItems.some((entry) => String(entry.bomId) === bomId),
      routingSelected: routingItems.some((entry) => String(entry.routingId) === routingId),
      fixedByPlan,
    },
    stepName('plan'),
  );

  /*
   * 생산계획: 확정 전 줄은 품목의 지금 ERP 기본 BOM과 BOM·Routing 단계의 Routing을 따른다. 서버가 작성중 계획에
   * 기본 BOM만 받는다(`BOM_NOT_DEFAULT`) — 확정 계획의 BOM을 이어 쓰지 않는다. 기본 BOM이 없으면 비워 두고 막힌 까닭을
   * 하단 문구와 저장 실패 목록으로 알린다(#249).
   */
  const { change } = editor;
  useEffect(() => {
    if (boms.isPending || boms.isError) return;
    editor.rows.forEach((row) => {
      if (row.confirmed || row.isPending) return;
      // MES 계획은 저장한 개정을 보존한다. 공통 기본값은 새 행에 쓰고, 명시적으로 변경한 개정만 저장 행에 적용한다.
      if (
        (!order.isMesInternal || bomChoice !== null || !row.draft.bomId) &&
        row.draft.bomId !== draftBomId
      )
        change(row.key, 'bomId', draftBomId);
      if (routingId !== '' && row.draft.routingId !== routingId)
        change(row.key, 'routingId', routingId);
    });
  }, [
    draftBomId,
    change,
    editor.rows,
    routingId,
    boms.isPending,
    boms.isError,
    bomChoice,
    order.isMesInternal,
  ]);
  const rowName = (row: (typeof editor.rows)[number]) =>
    row.planNo ??
    `${row.draft.planDate} / ${formatQty(Number(row.draft.plannedQty) || 0)} ${uomLabelOf(order.uomId)}`;
  const unconfirmedRows = editor.rows.filter((row) => !row.confirmed);
  const expiredPlans = pastUnreleasedPlans(editor.rows, allWorkOrders.data ?? []);
  const invalidRow = unconfirmedRows
    .map((row) => {
      const errors = validatePlanningDraft(row.draft);
      const field = (Object.keys(PLAN_FIELD_NAMES) as ProductionPlanDraftField[]).find(
        (name) => errors[name] !== undefined,
      );
      return field === undefined
        ? null
        : {
            plan: rowName(row),
            field: PLAN_FIELD_NAMES[field] ?? '',
            master: MASTER_FIELD_KIND[field],
          };
    })
    .find((entry) => entry !== null);
  /*
   * 한 라인 · 한 날 · 한 교대에는 계획 하나 — 선택 계획 편집에서도 막는다(사용자 지시 2026-12-02). 이 ERP W/O 의 계획(저장 전
   * 줄 포함)과 같은 공장의 다른 ERP W/O 계획을 견준다(line-day-plans.ts).
   */
  const planShifts = usePlanShifts();
  const slots = usePlanSlotConflicts(
    editor.rows.map((row) => ({
      key: row.key,
      planDate: row.draft.planDate,
      plannedLineId: row.draft.plannedLineId,
      plannedShiftId: row.draft.plannedShiftId,
      by: displayErpOrderNo(order),
      label: rowName(row),
      editable: !row.confirmed,
    })),
    order.plantId == null ? [] : [order.plantId],
    [order.productionOrderId],
  );
  const slotLineName = (lineId: string) =>
    lines.data?.items.find((line) => String(line.productionLineId) === lineId)?.lineName ?? '';
  const slotWhere = (row: (typeof editor.rows)[number]) =>
    [
      row.draft.planDate,
      slotLineName(row.draft.plannedLineId),
      planShifts.shiftName(row.draft.plannedShiftId),
    ]
      .filter(Boolean)
      .join(' ');
  const slotTakenRow = unconfirmedRows.find((row) => slots.conflicts.has(row.key));
  const [planFailures, setPlanFailures] = useState<string[]>([]);
  /* 불러온 뒤 서버 계획이 바뀌어 저장이 409로 돌아온 경우. 덮어쓰지 않고 다시 불러오기를 안내한다. */
  const [planConflict, setPlanConflict] = useState<ApiError | null>(null);
  const plan = judgePlan(
    {
      loading: !editor.isHydrated,
      pastDate: expiredPlans.length > 0,
      rowCount: editor.rows.length,
      unconfirmed: unconfirmedRows.length,
      invalid: invalidRow ?? null,
      missingLine: (() => {
        const row = unconfirmedRows.find((entry) => entry.draft.plannedLineId === '');
        return row === undefined ? null : rowName(row);
      })(),
      slotTaken:
        slotTakenRow === undefined
          ? null
          : {
              plan: rowName(slotTakenRow),
              where: slotWhere(slotTakenRow),
              holder: slotHolderText(slots.conflicts.get(slotTakenRow.key)!),
            },
      slotCheck: slots.failed ? 'failed' : slots.checking ? 'checking' : null,
      /* 확정 계획량(서버 값) + 작성중 줄. W/O 가 모두 취소된 확정 계획은 세지 않는다(#250). */
      totalQty:
        confirmedQty +
        unconfirmedRows.reduce((sum, row) => sum + (Number(row.draft.plannedQty) || 0), 0),
      confirmedQty,
      orderQty: order.orderQty,
      saveFailed: planFailures.length > 0 || planConflict !== null,
    },
    stepName('assign'),
  );
  const planDirty = unconfirmedRows.some((row) => row.productionPlanId === null || row.isDirty);
  const [planBusy, setPlanBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const planLines = (lines.data?.items ?? []).map((line) => ({
    id: line.productionLineId,
    code: line.lineCode,
    name: line.lineName,
  }));
  const lineName = (lineId: number | null) => {
    const line = planLines.find((entry) => entry.id === lineId);
    return line === undefined ? null : named(line.name, line.code);
  };

  /* 4M 배정 */
  const unreleased = useUnreleasedWorkOrders(order.productionOrderId);
  const readiness = useWorkOrderReadiness(unreleased.data);
  const blockedIds = useMemo(
    () =>
      readiness === undefined
        ? undefined
        : new Set(readiness.filter((entry) => !entry.ready).map((entry) => entry.workOrderId)),
    [readiness],
  );
  const firstBlockedReadiness = readiness?.find((entry) => !entry.ready);
  const firstBlocked = unreleased.data?.find(
    (entry) => entry.workOrderId === firstBlockedReadiness?.workOrderId,
  );
  const [assignSelected, setAssignSelected] = useState<number | null>(null);
  /* 고른 W/O를 다시 눌러 풀었다 — 첫 W/O를 저절로 다시 고르지 않는다. */
  const [assignCleared, setAssignCleared] = useState(false);
  const selectAssign = (workOrderId: number | null) => {
    setAssignCleared(workOrderId === null);
    setAssignSelected(workOrderId);
  };
  const [assignDirty, setAssignDirty] = useState(false);
  const [pendingStep, setPendingStep] = useState<ProcessStepKey | null>(null);
  const selectedWorkOrder = unreleased.data?.find((entry) => entry.workOrderId === assignSelected);
  const assign = judgeAssign(
    {
      loading: unreleased.isPending || readiness === undefined,
      pending: unreleased.data?.length ?? 0,
      blocked: blockedIds?.size ?? 0,
      unsaved:
        assignDirty && selectedWorkOrder !== undefined ? selectedWorkOrder.workOrderNo : null,
      firstBlocked:
        firstBlocked === undefined || firstBlockedReadiness === undefined
          ? null
          : {
              operation: firstBlocked.operationName,
              field:
                firstBlockedReadiness.missingField === null
                  ? null
                  : tp.assign.fields[firstBlockedReadiness.missingField],
              finding:
                firstBlockedReadiness.finding === null
                  ? null
                  : readableFinding(firstBlockedReadiness.finding),
            },
    },
    stepName('release'),
  );
  const judgments: Record<Exclude<ProcessStepKey, 'release'>, StepJudgment> = {
    master,
    plan,
    assign,
  };

  /* 배포 확인 */
  const defaultLots = useDefaultLotSizes(unreleased.data ?? []);
  const issueDates = useReleaseIssueDates(unreleased.data ?? [], order.plantId);
  const [lotSizeTexts, setLotSizeTexts] = useState<Record<number, string>>({});
  const [failures, setFailures] = useState<ReleaseFailure[]>([]);
  /** 배포 순간의 자재 준비 안내 — 채울 자재 · 자재 창고에도 없는 자재 · 생산 전 반제품(서버 #1318). */
  const [materialReadiness, setMaterialReadiness] = useState<ReadinessNotice | null>(null);
  const [releasing, setReleasing] = useState(false);
  /* 같은 W/O와 LOT 크기의 배포는 반영될 때까지 같은 멱등 키를 다시 쓴다(옛 배포 화면의 until-applied 수명). */
  const releaseKeys = useRef(new Map<string, string>());
  const releaseLines =
    unreleased.data === undefined
      ? undefined
      : toReleaseLines(unreleased.data, lotSizeTexts, defaultLots);
  const missingLotLine = releaseLines?.find((line) => line.lotSize === null);
  const missingLot = missingLotLine?.workOrder.workOrderNo ?? null;
  /* 안내는 고칠 곳인 품목을 말하고 [품목 정보 열기]로 그 품목을 연다(사용자 결정 2026-12-03). */
  const missingLotItemId = missingLotLine?.workOrder.itemId ?? null;
  const missingLotItem = useItemCodeNames(missingLotItemId === null ? [] : [missingLotItemId]).get(
    missingLotItemId ?? -1,
  );
  const releaseGuidance = judgeRelease(
    releaseLines === undefined || releaseLines.length === 0 || missingLot === null
      ? null
      : (missingLotItem?.itemCode ?? ''),
  );

  const lotDirty = Object.entries(lotSizeTexts).some(
    ([workOrderId, text]) => text !== String(defaultLots.get(Number(workOrderId)) ?? ''),
  );
  useEffect(() => {
    onDirtyChange?.(planDirty || distributionDirty || assignDirty || lotDirty);
  }, [planDirty, distributionDirty, assignDirty, lotDirty, onDirtyChange]);

  /* 단계 */
  const [step, setStep] = useState<ScreenStep | null>(null);
  const [releaseSelectedId, setReleaseSelectedId] = useState<number | null>(null);
  /* 고른 작업지시를 다시 눌러 풀었다 — 첫 작업지시를 저절로 다시 고르지 않는다. */
  const [releaseCleared, setReleaseCleared] = useState(false);
  const selectRelease = (workOrderId: number | null) => {
    setReleaseCleared(workOrderId === null);
    setReleaseSelectedId(workOrderId);
  };
  const materials = useReleaseMaterials(
    (releaseLines ?? []).map((line) => ({ ...line.workOrder, plantId: order.plantId })),
    step === 'release' || step === 'done',
  );

  const [completedView, setCompletedView] = useState<ProcessStepKey>('release');
  const stepChangeRef = useRef(onStepChange);
  stepChangeRef.current = onStepChange;
  useEffect(() => {
    if (step !== null && step !== 'done') stepChangeRef.current?.(step);
  }, [step]);
  const [releaseAttempts, setReleaseAttempts] = useState<ReleaseAttempt[]>([]);
  const loading =
    boms.isPending ||
    routings.isPending ||
    !editor.isHydrated ||
    unreleased.isPending ||
    allWorkOrders.isPending ||
    readiness === undefined;
  const cancellation = useProductionOrderDetail(
    confirmedPlans.length > 0 ? order.productionOrderId : null,
  );
  const canUnconfirm =
    confirmedPlans.length > 0 &&
    cancellation.isSuccess &&
    !cancellation.isFetching &&
    cancellation.data.canUnconfirmPlans === true &&
    !allWorkOrders.isPending &&
    !allWorkOrders.isError &&
    !(allWorkOrders.data ?? []).some(
      (work) => work.releasedAt || !['PLANNED', 'CANCELLED'].includes(work.statusCode),
    ) &&
    !planDirty &&
    !distributionDirty &&
    !assignDirty &&
    !lotDirty;
  /*
   * 확정한 뒤에는 생산계획 단계의 수동 · 자동 분배 단추 자리에 확정 취소를 둔다(사용자 지시 2026-12-03). 취소할 수 없는 상태
   * (배포 · 진행한 W/O, 편집 중 등)면 그 자리를 비운다. 확정 계획이 있어도 미계획 수량이 남았으면(W/O 취소 · ERP 수량 변경,
   * #250) 분배 단추를 두고 그 앞에 둔다.
   */
  const unconfirmAction = canUnconfirm ? (
    <OrderPlanUnconfirm
      orderId={order.productionOrderId}
      onDone={async () => {
        await invalidateFlow(queryClient);
        await queryClient.invalidateQueries({
          queryKey: ['production-order-proposal-audit', String(order.productionOrderId)],
        });
        setStep('plan');
        toast.show({
          variant: 'success',
          description: '편성 수정으로 되돌렸습니다. 계획을 다시 고칠 수 있습니다.',
        });
      }}
    />
  ) : null;
  const alreadyReleased =
    !loading &&
    plan.complete &&
    (unreleased.data?.length ?? 0) === 0 &&
    (order.liveWorkOrderCount ??
      allWorkOrders.data?.filter((work) => work.statusCode !== 'CANCELLED').length ??
      0) > 0;
  useEffect(() => {
    if (step !== null || loading) return;
    /* 처음 한 번만 정한다(T-W-C 처음 여는 단계). 이후 이동은 사용자가 한다. */
    setStep(
      alreadyReleased ||
        (allWorkOrders.data ?? []).some((entry) =>
          ['RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED'].includes(entry.statusCode),
        )
        ? 'done'
        : initialStep && canEnter(initialStep, judgments)
          ? initialStep
          : planFacts.length === 0
            ? 'master'
            : firstOpenStep(judgments),
    );
  }, [
    alreadyReleased,
    allWorkOrders.data,
    initialStep,
    judgments,
    loading,
    planFacts.length,
    step,
  ]);
  useEffect(() => {
    if (step === 'assign' && assignSelected === null && !assignCleared) {
      const first = firstBlocked ?? unreleased.data?.[0];
      if (first !== undefined) setAssignSelected(first.workOrderId);
    }
  }, [assignCleared, assignSelected, firstBlocked, step, unreleased.data]);

  /* 계획을 확정하면 서버가 자동 계획 결과(머리 칩)를 다시 정한다. 머리 요약을 그 값으로 맞춘다. */
  const plansUpdatedAt = editor.plans.dataUpdatedAt;
  useEffect(() => {
    if (plansUpdatedAt === 0) return;
    void queryClient.invalidateQueries({
      queryKey: worklistKeys.byNumber(order.productionOrderNo),
    });
  }, [order.productionOrderNo, plansUpdatedAt, queryClient]);

  const derivedBase = deriveWorklistState(order);
  /* 서버 사유에 없어도 데이터로 보이는 막힘(작성 중 계획의 생산 라인 없음)을 앞에 둔다(T-W-C 처음 여는 단계와 같은 판단). */
  const derived =
    expiredPlans.length > 0
      ? { ...derivedBase, state: 'ACTION_REQUIRED' as const }
      : derivedBase.state === 'ACTION_REQUIRED' &&
          order.autoPlan?.status === 'NEEDS_REVIEW' &&
          unconfirmedRows.some((row) => row.draft.plannedLineId === '') &&
          !derivedBase.reasons.some((reason) => reason.code === 'LINE_UNKNOWN')
        ? { ...derivedBase, reasons: [{ code: 'LINE_UNKNOWN' }, ...derivedBase.reasons] }
        : derivedBase;
  const lastSearch = useMemo(() => rememberedWorklistSearch(), []);

  const savePlans = useCallback(
    async (confirm: boolean) => {
      if (
        (confirm && pastUnreleasedPlans(editor.rows, allWorkOrders.data ?? []).length > 0) ||
        editor.rows.some((row) => !row.confirmed && isPastPlanningDate(row.draft.planDate))
      ) {
        setPlanFailures([pastPlanningDateMessage()]);
        return;
      }
      setPlanBusy(true);
      setPlanFailures([]);
      setPlanConflict(null);
      const result = await runPlanStep(
        client,
        editor.rows,
        {
          productionOrderId: order.productionOrderId,
          uomId: order.uomId,
          shiftStartOf: planShifts.shiftStart,
        },
        confirm,
      );
      result.saved.forEach(({ key, plan: saved }) => editor.settle(key, saved));
      result.failures.forEach((failure) => editor.setErrors(failure.key, failure.errors));
      await invalidateFlow(queryClient);
      setPlanBusy(false);
      if (result.failures.length > 0) {
        const conflict = result.failures.find((failure) => failure.error?.kind === 'conflict');
        if (conflict?.error !== undefined && conflict.error !== null) {
          setPlanConflict(conflict.error);
        }
        setPlanFailures(
          result.failures.flatMap((failure) => {
            if (failure.error?.kind === 'conflict') return [];
            if (failure.message !== null) return [failure.message];
            /* 저장 전 검사에서 막힌 줄. 편집 영역에 없는 칸(BOM·Routing)은 칸 오류가 보일 곳이 없어 여기서 알린다(#249). */
            const kind = (['bomId', 'routingId'] as const)
              .filter((name) => failure.errors[name] !== undefined)
              .map((name) => MASTER_FIELD_KIND[name])[0];
            const row = editor.rows.find((entry) => entry.key === failure.key);
            if (kind === undefined || row === undefined) return [];
            return [masterUnsetText(kind, row.planNo ?? tp.plan.newRow(row.displayNo))];
          }),
        );
        return;
      }
      if (confirm) {
        /* 확정하면 바로 다음 단계로 넘어간다(T-W-C 중간 단계의 확정). */
        await queryClient.refetchQueries({
          queryKey: ['work-orders', 'by-order', order.productionOrderId],
        });
        setAssignSelected(null);
        setAssignCleared(false);
        setStep('assign');
      } else {
        toast.show({ variant: 'success', description: messages.common.saved });
      }
    },
    [
      client,
      editor,
      allWorkOrders.data,
      order.productionOrderId,
      order.uomId,
      planShifts.shiftStart,
      queryClient,
      toast,
    ],
  );

  if (step === null) {
    return (
      <div role="status" aria-label={tp.loading}>
        <SkeletonText lines={6} />
      </div>
    );
  }

  const steps: ProcessStep[] = STEP_KEYS.map((key) => ({
    key,
    label: stepName(key),
    status:
      step === 'done'
        ? key === 'release' &&
          (allWorkOrders.data ?? []).some((entry) =>
            ['PLANNED', 'CONFIRMED'].includes(entry.statusCode),
          )
          ? 'current'
          : 'complete'
        : key === step
          ? 'current'
          : key !== 'release' && judgments[key].complete && canEnter(key, judgments)
            ? 'complete'
            : 'pending',
    canReturn: true,
  }));
  const index = step === 'done' ? STEP_KEYS.length : STEP_KEYS.indexOf(step);
  const nextKey = step === 'done' ? undefined : STEP_KEYS[index + 1];

  const release = async () => {
    if (expiredPlans.length) {
      setPlanFailures([pastPlanningDateMessage()]);
      setStep('plan');
      return;
    }
    if (
      !materials.ready ||
      releasing ||
      releaseLines === undefined ||
      releaseLines.length === 0 ||
      missingLot !== null
    )
      return;
    setReleasing(true);
    setFailures([]);
    const attempts: ReleaseAttempt[] = [];
    for (const line of releaseLines) {
      const signature = JSON.stringify([
        line.workOrder.workOrderId,
        line.lotSize,
        materials.confirmations[line.workOrder.workOrderId],
      ]);
      const key = releaseKeys.current.get(signature) ?? createIdempotencyKey();
      releaseKeys.current.set(signature, key);
      const attempt = await releaseWorkOrder(
        client,
        queryClient,
        { workOrderId: line.workOrder.workOrderId, workOrderNo: line.workOrder.workOrderNo },
        line.lotSize,
        key,
        materials.confirmations[line.workOrder.workOrderId],
      );
      if (attempt.status === 'released') releaseKeys.current.delete(signature);
      attempts.push(attempt);
    }
    await invalidateFlow(queryClient);
    setReleasing(false);
    const combined = [
      ...releaseAttempts.filter(
        (old) => !attempts.some((entry) => entry.workOrderId === old.workOrderId),
      ),
      ...attempts,
    ];
    setMaterialReadiness(readinessNotice(combined));
    setReleaseAttempts(combined);
    const problems = attempts.filter((attempt) => attempt.status !== 'released');
    if (problems.length === 0) {
      setLotSizeTexts({});
      setStep('done');
    } else {
      setFailures(toReleaseFailures(problems, tp.release.failed));
      setStep(problems.some((attempt) => attempt.materialErrors?.length) ? 'release' : 'done');
    }
  };

  /* 지난 단계 요약: 지난 단계에서 정한 값만. 단계별 묶음과 「라벨 값」 쌍(T-W-C 지난 단계 요약 형식) */

  const guidance =
    step === 'done'
      ? { text: '' }
      : step === 'release'
        ? releaseGuidance
        : judgments[step].guidance;
  /* BOM·Routing 단계에서는 카드 안 단추가 고칠 화면을 연다 — 아래 줄에 같은 단추를 겹쳐 두지 않는다(2026-11-27). */
  const remainingLink =
    step === 'plan' && invalidRow?.master === 'bom' ? (
      <Link className="action-link-button" to="/system/erp-data/boms">
        {tp.links.bom}
      </Link>
    ) : step === 'release' && missingLot !== null && missingLotItemId !== null ? (
      /* 품목 화면(기준정보 › 품목 정보)의 그 품목 — 새 탭으로 열어 이 화면의 배포 확인을 잃지 않는다. */
      <Link
        className="action-link-button"
        to={`/master-data/item-extended-attrs?${new URLSearchParams({
          ...(missingLotItem?.itemCode ? { q: missingLotItem.itemCode } : {}),
          type: 'all',
          item: String(missingLotItemId),
        }).toString()}`}
        target="_blank"
        rel="noreferrer"
      >
        {tp.links.item}
      </Link>
    ) : undefined;

  /*
   * 저장하지 않은 변경(T-W-C 저장하지 않은 변경): 생산계획의 고친 줄, 4M 편집, 배포 확인의 LOT 크기.
   * 단계 표시와 [이전]은 지금 단계의 변경을, 화면을 떠나는 이동은 모든 변경을 확인한다.
   */
  const unsavedIn = (key: ScreenStep): boolean =>
    key === 'plan'
      ? planDirty || distributionDirty
      : key === 'assign'
        ? assignDirty
        : key === 'release' && lotDirty;
  const goTo = (key: string) => {
    if (step === 'done') {
      setCompletedView(key as ProcessStepKey);
      return;
    }
    if (key !== step && unsavedIn(step)) {
      setPendingStep(key as ProcessStepKey);
      return;
    }
    setStep(key as ProcessStepKey);
  };
  const discardStep = (key: ScreenStep) => {
    if (key === 'plan') {
      setPlanFailures([]);
      setPlanConflict(null);
      editor.discard();
    } else if (key === 'assign') setAssignDirty(false);
    else if (key === 'release') setLotSizeTexts({});
  };

  const releaseInformation = (readOnly: boolean) => (
    <ReleaseStep
      onSelectedWorkOrderChange={selectRelease}
      onListOrderChange={(ids) =>
        setReleaseListOrder((current) => (current.join(',') === ids.join(',') ? current : ids))
      }
      selectedWorkOrderId={releaseSelectedId}
      workOrderCleared={releaseCleared}
      materialReview={(workOrderId) =>
        !readOnly && (
          <ReleaseMaterials
            plain
            review={materials}
            workOrderId={workOrderId}
            disabled={releasing}
            errors={releaseAttempts.flatMap((attempt) =>
              (attempt.materialErrors ?? []).map((error) => ({
                ...error,
                workOrderId: attempt.workOrderId,
              })),
            )}
          />
        )
      }
      materialCheckOf={
        readOnly
          ? undefined
          : (workOrderId) =>
              materialCheckOf(
                materials,
                workOrderId,
                releaseAttempts.find((attempt) => attempt.workOrderId === workOrderId)
                  ?.materialErrors?.length ?? 0,
              )
      }
      readOnly={readOnly}
      reviewPlans={planFacts.map((plan) => ({
        ...plan,
        bomLabel: (() => {
          const bom = bomItems.find((value) => value.bomId === plan.bomId);
          return bom ? `${bom.bomCode} (개정 ${bom.bomVersion})` : `BOM ID ${plan.bomId}`;
        })(),
        routingLabel: (() => {
          const routing = routingItems.find((value) => value.routingId === plan.routingId);
          return routing
            ? `${routing.routingCode} (개정 ${routing.routingVersion})`
            : `Routing ID ${plan.routingId}`;
        })(),
      }))}
      plantId={order.plantId ?? undefined}
      lines={readOnly ? toReleaseLines(liveWorkOrders, {}, defaultLots) : releaseLines}
      orderNo={displayErpOrderNo(order)}
      itemCode={item?.itemCode}
      itemName={item?.itemName}
      planDateOf={(planId) =>
        planFacts.find((entry) => entry.productionPlanId === planId)?.planDate ?? null
      }
      /* 배포 확인 상세의 생산 라인은 이름만(사용자 지시 2026-12-03). */
      lineNameOf={(lineId) => {
        const line = planLines.find((entry) => entry.id === lineId);
        return line === undefined ? tp.plan.workspace.unassigned : line.name;
      }}
      uomLabelOf={uomLabelOf}
      failures={readOnly ? [] : failures}
      issueDates={readOnly ? undefined : issueDates}
      revealErrors={false}
      onLotSizeChange={(workOrderId, value) =>
        setLotSizeTexts((current) => ({ ...current, [workOrderId]: value }))
      }
      linkedDocs={readOnly}
      releasedRequestsOf={(workOrderId) =>
        releaseAttempts.find((attempt) => attempt.workOrderId === workOrderId)
          ?.materialIssueRequests
      }
    />
  );

  const body = (() => {
    switch (step === 'done' && completedView !== 'release' ? completedView : step) {
      case 'master':
        return (
          <MasterStep
            orderNo={displayErpOrderNo(order)}
            itemLabel={item === undefined ? undefined : named(item.itemName, item.itemCode)}
            boms={{
              items: bomItems,
              isLoading: boms.isPending,
              isError: boms.isError,
              refetch: () => void boms.refetch(),
            }}
            routings={{
              items: routingItems,
              isLoading: routings.isPending,
              isError: routings.isError,
              refetch: () => void routings.refetch(),
            }}
            bomId={bomId}
            itemId={order.itemId}
            routingId={routingId}
            locked={step === 'done' || fixedByPlan}
            statusNameOf={codeNames.masterVersionStatus}
            onRoutingChange={setRoutingChoice}
            bomOptions={order.isMesInternal ? validInternalBoms : undefined}
            onBomChange={setBomChoice}
            plantId={order.plantId}
            quantity={order.orderQty}
          />
        );
      case 'plan':
        return (
          <>
            <SaveErrorBanner
              error={planConflict}
              onReload={() => {
                setPlanConflict(null);
                setPlanFailures([]);
                editor.discard();
              }}
            />
            <PlanStep
              confirmedAction={confirmedPlans.length > 0 ? unconfirmAction : undefined}
              /*
               * 수동 분배 C안(사용자 결정 2026-12-03) — 달력 판의 빈 칸을 눌러 그 칸에 계획을 넣는다. 날 · 라인 · 교대는 칸이
               * 정하므로 계획일 출처는 사람이 고른 날(USER)이다. 목록 보기에서는 [수동 분배] 창을 그대로 쓴다.
               */
              onAddAt={(slot) =>
                editor.add({
                  ...manualPlanDefaults(
                    order,
                    editor.rows,
                    planLines,
                    { bomId: draftBomId, routingId },
                    plantToday(),
                  ),
                  planDate: slot.planDate,
                  plannedLineId: slot.lineId,
                  plannedShiftId: slot.shiftId,
                  plannedQty: slot.qty,
                  planDateSourceCode: 'USER',
                })
              }
              addBlockedReason={
                !draftBomId
                  ? 'ERP 기본 BOM 확인 필요'
                  : !routingId
                    ? 'Routing 확인 필요'
                    : undefined
              }
              confirmedActionBeside={
                /* 확정만 있고 미계획 수량이 없으면 분배 단추 자리를 확정 취소로 바꾼다(계획일이 지난 것과는 상관없다). */
                editor.rows.some((row) => !row.confirmed) ||
                planQuantities(order.orderQty, order.confirmedPlanQty, editor.rows).remaining > 0
              }
              /*
               * [변경 이력]은 숨긴다(사용자 지시 2026-12-03). 되살릴 때는 progressAction 에
               * <ProposalAuditHistory id={String(order.productionOrderId)} number={displayErpOrderNo(order)} /> 를 넘긴다.
               */
              slotConflictOf={(row) => {
                const by = slots.conflicts.get(row.key);
                return by === undefined
                  ? undefined
                  : `${lineShiftTakenMessage(
                      row.draft.planDate,
                      slotLineName(row.draft.plannedLineId),
                      planShifts.shiftName(row.draft.plannedShiftId),
                      by,
                    )} 날짜나 생산 라인, 교대를 바꾸세요.`;
              }}
              distributionCycle={cycleTime}
              distributionCycleOperations={
                operations.data ? cycleOperationsOf(operations.data.items) : undefined
              }
              distributionItemId={order.itemId}
              distributionCycleTimeUnavailable={Boolean(routingId) && cycleTime === undefined}
              cycleTimeFor={(row) => (row.draft.routingId === routingId ? cycleTime : undefined)}
              currentOrderIds={[order.productionOrderId]}
              contextUnitLabelOf={uomLabelOf}
              hideEditorIdentity
              boardItem={{ code: item?.itemCode ?? '—', name: item?.itemName ?? '—' }}
              rowIdentityOf={() => ({
                orderNo: displayErpOrderNo(order),
                itemCode: item?.itemCode ?? '—',
                itemName: item?.itemName ?? '—',
              })}
              rows={editor.rows}
              pastConfirmedPlanIds={expiredPlans.flatMap((row) =>
                row.confirmed && row.productionPlanId !== null ? [row.productionPlanId] : [],
              )}
              orderQty={order.orderQty}
              confirmedQty={order.confirmedPlanQty}
              uomLabel={uomLabelOf(order.uomId)}
              plantId={order.plantId}
              lines={planLines}
              statusNameOf={codeNames.productionPlanStatus}
              disabled={step === 'done' || planBusy || !master.complete}
              failures={planFailures}
              addDisabled={
                planQuantities(order.orderQty, order.confirmedPlanQty, editor.rows).remaining <= 0
              }
              onAdd={() => setAddOpen(true)}
              distributionStartDate={recommendedPlanDate(order.plannedStartDate, plantToday())}
              distributionLines={planLines.filter(
                (line) =>
                  lines.data?.items.find((item) => item.productionLineId === line.id)?.isActive,
              )}
              distributionDecimalScale={uoms.decimalScaleOf?.(order.uomId)}
              distributionIdentity={{
                orderNo: displayErpOrderNo(order),
                itemCode: item?.itemCode ?? '—',
                itemName: item?.itemName ?? '—',
              }}
              distributionOrderLabel={`${displayErpOrderNo(order)} / ${item === undefined ? '' : named(item.itemName, item.itemCode)}`}
              onDistributionDirtyChange={setDistributionDirty}
              onAppend={(drafts) =>
                editor.addMany(drafts.map((draft) => ({ ...draft, bomId: draftBomId, routingId })))
              }
              onSplit={(row, qty) =>
                editor.splitMany(row.key, qty, uoms.decimalScaleOf?.(order.uomId))
              }
              onChange={(key, field, value) => {
                editor.change(key, field, value);
                if (field === 'planDate')
                  setPlanFailures((items) =>
                    items.filter((item) => item !== pastPlanningDateMessage()),
                  );
              }}
              onRemove={(row) => {
                if (row.productionPlanId === null) {
                  editor.remove(row.key);
                  return;
                }
                setPlanConflict(null);
                void deletePlan(client, row.productionPlanId, row.versionNo).then(async (error) => {
                  if (error?.kind === 'conflict') setPlanConflict(error);
                  else if (error !== null) setPlanFailures([apiErrorText(error)]);
                  else {
                    editor.remove(row.key);
                    await invalidateFlow(queryClient);
                  }
                });
              }}
            />
          </>
        );
      case 'assign':
        return (
          <AssignStep
            readOnly={step === 'done'}
            statusNameOf={codeNames.workOrderStatus}
            erpStorage={step === 'done' ? undefined : order}
            itemLabel={item === undefined ? undefined : named(item.itemName, item.itemCode)}
            actionTargetId={assignActionTargetId}
            workOrders={
              step === 'done'
                ? allWorkOrders.data?.filter((work) => work.statusCode !== 'CANCELLED')
                : unreleased.data
            }
            blockedIds={step === 'done' ? new Set<number>() : blockedIds}
            plantId={order.plantId}
            planDateOf={(planId) =>
              planFacts.find((entry) => entry.productionPlanId === planId)?.planDate ?? null
            }
            lineNameOf={(lineId) => {
              const line = planLines.find((entry) => entry.id === lineId);
              return line === undefined
                ? tp.plan.workspace.unassigned
                : named(line.name, line.code);
            }}
            uomLabelOf={uomLabelOf}
            selectedId={assignSelected}
            cleared={assignCleared}
            onSelect={selectAssign}
            onDirtyChange={setAssignDirty}
          />
        );
      case 'release':
        return releaseInformation(false);
      case 'done':
        return (
          <>
            {expiredPlans.length > 0 && (
              <AlertBanner
                variant="warning"
                title={pastPlanningDateMessage()}
                action={
                  <Button variant="outlined" onClick={() => setStep('plan')}>
                    계획일 확인
                  </Button>
                }
              />
            )}
            {/* 배포 완료 내역은 한 줄 카드로 맨 위 — 그 아래 배포 확인 목록 · 상세(사용자 지시 2026-12-03). */}
            <ReleaseResult
              focusedWorkOrderId={releaseSelectedId}
              focusCleared={releaseCleared}
              plans={planFacts}
              workOrders={inReleaseListOrder(liveWorkOrders)}
              pending={allWorkOrders.isPending}
              failed={allWorkOrders.isError}
              attempts={releaseAttempts}
              readiness={materialReadiness}
              uomLabelOf={uomLabelOf}
              lineNameOf={(id) => (id === null ? '미지정' : (lineName(id) ?? `ID ${id}`))}
              statusName={codeNames.workOrderStatus}
              retrying={releasing}
              onRetry={() => void release()}
              onEdit={() => setStep(expiredPlans.length ? 'plan' : 'assign')}
            />
            {releaseInformation(true)}
          </>
        );
    }
  })();

  /* 아래 [이전 · 다음 작업지시]는 목록에 보이는 차례(작업일 정렬 반영)를 따른다. */
  const releaseNavigationOrders = inReleaseListOrder(
    step === 'done' ? liveWorkOrders : (releaseLines ?? []).map((line) => line.workOrder),
  );
  /* 풀었으면 -1 — [다음 작업지시]가 첫 작업지시를 연다. */
  const releaseNavigationIndex = releaseCleared
    ? -1
    : Math.max(
        0,
        releaseNavigationOrders.findIndex((row) => row.workOrderId === releaseSelectedId),
      );
  const releaseNavigation = (
    <div className="erp-release-work-order-navigation" role="group" aria-label="배포 작업지시 이동">
      <Button
        variant="outlined"
        disabled={releasing || releaseNavigationOrders.length === 0 || releaseNavigationIndex <= 0}
        onClick={() =>
          selectRelease(releaseNavigationOrders[releaseNavigationIndex - 1]?.workOrderId ?? null)
        }
      >
        이전 작업지시
      </Button>
      <span aria-live="polite">
        {releaseNavigationOrders.length ? releaseNavigationIndex + 1 : 0} /{' '}
        {releaseNavigationOrders.length}
      </span>
      <Button
        variant="outlined"
        disabled={releasing || releaseNavigationIndex >= releaseNavigationOrders.length - 1}
        onClick={() =>
          selectRelease(releaseNavigationOrders[releaseNavigationIndex + 1]?.workOrderId ?? null)
        }
      >
        다음 작업지시
      </Button>
    </div>
  );
  const primary = (() => {
    if (step === 'done') {
      return (
        <>
          <Button variant="outlined" onClick={() => void navigate(worklistPath(lastSearch))}>
            {josa(tp.done.toWorklist, '으로/로')}
          </Button>
        </>
      );
    }
    const prev =
      index > 0 ? (
        <Button variant="outlined" onClick={() => goTo(STEP_KEYS[index - 1] ?? 'master')}>
          {messages.screenPatterns.actionBar.prev}
        </Button>
      ) : null;
    if (step === 'release') {
      return (
        <>
          {prev}
          <Button
            loading={releasing}
            disabled={
              !materials.ready || releasing || missingLot !== null || expiredPlans.length > 0
            }
            aria-describedby={remainingId}
            onClick={() => void release()}
          >
            {tp.release.release}
          </Button>
        </>
      );
    }
    if (step === 'plan' && !plan.complete) {
      return (
        <>
          {prev}
          <Button
            loading={planBusy}
            disabled={!plan.canConfirm || planBusy || distributionDirty}
            aria-describedby={plan.canConfirm && !distributionDirty ? undefined : remainingId}
            /* 확인 창 없이 바로 확정한다 — 확정한 계획은 계획 확정 취소로 되돌릴 수 있다(사용자 지시 2026-12-02). */
            onClick={() => void savePlans(true)}
          >
            {tp.plan.confirm}
          </Button>
        </>
      );
    }
    const complete = judgments[step].complete;
    return (
      <>
        {prev}
        <Button
          variant={step === 'assign' ? 'outlined' : undefined}
          disabled={!complete || expiredPlans.length > 0 || (step === 'plan' && distributionDirty)}
          aria-describedby={
            complete && !(step === 'plan' && distributionDirty) ? undefined : remainingId
          }
          onClick={() => nextKey !== undefined && goTo(nextKey)}
        >
          {messages.screenPatterns.actionBar.next(nextKey === undefined ? '' : stepName(nextKey))}
        </Button>
      </>
    );
  })();

  const dirtyPlans = step === 'plan' && planDirty;

  return (
    <ProcessPage
      backLabel={tp.back}
      compactHead
      onBack={() => void navigate(worklistPath(lastSearch))}
      title={
        step === 'done'
          ? completedView === 'release'
            ? '배포 결과'
            : stepName(completedView)
          : tp.title
      }
      badges={
        <>
          <ProcessStateBadge state={derived.state} />
          <ReasonChips
            reasons={derived.reasons}
            detail={{
              orderQty: formatQty(order.orderQty),
              plannedQty: formatQty(confirmedQty + (order.draftPlanQty ?? 0)),
              uom: uomLabelOf(order.uomId),
            }}
          />
        </>
      }
      summary={
        <WorkOrderOverview
          identityOnly
          order={order}
          item={item}
          unitLabel={uomLabelOf(order.uomId)}
        />
      }
      headerActions={
        /* 「생산계획 자동 전개 다시 실행」은 없앴다 — 자동 전개 제안 화면을 지웠다(사용자 지시 2026-12-02). */
        /* 확정 취소는 머리에서 뺐다 — 생산계획 단계의 분배 단추 자리에 있다(사용자 지시 2026-12-03). */
        order.isMesInternal ? (
          <div className="production-order-head-actions">
            {order.isMesInternal ? (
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
                      setLinkOpen(true);
                    }}
                  >
                    {order.erpOrderNo ? 'ERP W/O 연결 정보' : 'ERP W/O 연결'}
                  </Button>
                )}
              </PopoverButton>
            ) : null}
            {linkOpen && (
              <InternalOrderLinkDialog
                id={order.productionOrderId}
                uomId={order.uomId}
                item={item}
                plannedQty={confirmedQty + (order.draftPlanQty ?? 0)}
                current={order}
                onClose={() => setLinkOpen(false)}
              />
            )}
          </div>
        ) : undefined
      }
      stepNavigation={
        <Tabs
          className="erp-wo-stage-tabs"
          aria-label={messages.screenPatterns.processPage.steps}
          value={step === 'done' ? completedView : step}
          onChange={(key) => goTo(key as ProcessStepKey)}
          items={steps.map((entry, index) => ({
            value: entry.key,
            label: (
              <>
                <span className="erp-wo-stage-index" aria-hidden="true">
                  {index + 1}.
                </span>
                {entry.label}
              </>
            ),
            content: null,
            disabled: step !== 'done' && !canEnter(entry.key as ProcessStepKey, judgments),
          }))}
        />
      }
      steps={steps}
      onSelectStep={goTo}
      bodyScrollKey={step === 'done' ? completedView : (step ?? undefined)}
      actionBar={
        <ActionBar
          remaining={
            step === 'plan' && distributionDirty
              ? '분배 미리보기를 적용하거나 조건 변경을 취소하세요.'
              : step === 'master' && master.complete
                ? tp.master.checked
                : (guidance?.text ?? null)
          }
          remainingLink={step === 'master' && master.complete ? undefined : remainingLink}
          remainingId={remainingId}
          leading={
            step === 'done' ? (
              /* [이전 · 다음 작업지시]는 배포 확인 탭에서만 — 다른 탭에서는 고른 작업지시가 없다(사용자 지시 2026-12-03). */
              completedView === 'release' ? (
                releaseNavigation
              ) : undefined
            ) : dirtyPlans ? (
              <Button
                variant="outlined"
                disabled={planBusy || slots.conflicts.size > 0}
                aria-describedby={slots.conflicts.size > 0 ? remainingId : undefined}
                onClick={() => void savePlans(false)}
              >
                {tp.plan.saveDraft}
              </Button>
            ) : step === 'assign' ? (
              <div id={assignActionTargetId} className="erp-wo-assign-footer-actions" />
            ) : undefined
          }
        >
          {primary}
        </ActionBar>
      }
    >
      {body}
      <LeaveGuard when={planDirty || distributionDirty || assignDirty || lotDirty} />
      {pendingStep !== null && (
        <DiscardDialog
          onCancel={() => setPendingStep(null)}
          onConfirm={() => {
            const next = pendingStep;
            setPendingStep(null);
            discardStep(step);
            setStep(next);
          }}
        />
      )}
      {addOpen && (
        <PlanAddDialog
          targets={[
            {
              id: order.productionOrderNo,
              plantId: order.plantId,
              label: `${displayErpOrderNo(order)} / ${item ? named(item.itemName, item.itemCode) : ''}`,
              unit: uomLabelOf(order.uomId),
              remaining: planQuantities(order.orderQty, order.confirmedPlanQty, editor.rows)
                .remaining,
              decimalScale: uoms.decimalScaleOf?.(order.uomId),
              lines: planLines.filter(
                (line) =>
                  lines.data?.items.find((item) => item.productionLineId === line.id)?.isActive,
              ),
              defaults: manualPlanDefaults(
                order,
                editor.rows,
                planLines.filter(
                  (line) =>
                    lines.data?.items.find((item) => item.productionLineId === line.id)?.isActive,
                ),
                { bomId: draftBomId, routingId },
                plantToday(),
              ),
            },
          ]}
          existing={editor.rows.map((row) => ({
            planDate: row.draft.planDate,
            plannedLineId: row.draft.plannedLineId,
            plannedShiftId: row.draft.plannedShiftId,
            orderNo: displayErpOrderNo(order),
            targetId: order.productionOrderNo,
            label: rowName(row),
          }))}
          orderIds={[order.productionOrderId]}
          onClose={() => setAddOpen(false)}
          onAdd={(_, draft) => {
            editor.add(draft);
            setAddOpen(false);
          }}
        />
      )}
    </ProcessPage>
  );
};

export interface ProductionOrderProcessScreenProps {
  /** 권한 안내가 가리킬 메뉴 경로. 라우트가 사이드바 이름으로 넘긴다. */
  permissionMenuPath?: string | null;
}

export const ProductionOrderProcessScreen = ({
  permissionMenuPath = null,
}: ProductionOrderProcessScreenProps) => {
  const { productionOrderNo = '' } = useParams();
  const [params] = useSearchParams();
  const selectedOrders = [...new Set((params.get('orders') ?? '').split(',').filter(Boolean))];
  const navigate = useNavigate();
  const order = useProductionOrderByNumber(productionOrderNo);

  if (order.isPending) {
    return (
      <div role="status" aria-label={tp.loading}>
        <SkeletonText lines={6} />
      </div>
    );
  }
  if (order.isError && isForbidden(order.error)) {
    return <ForbiddenNotice menuPath={permissionMenuPath} />;
  }
  if (order.isError || order.data === null) {
    return (
      <AlertBanner
        variant={order.isError ? 'error' : 'warning'}
        title={order.isError ? tp.loadFailed : tp.notFound}
        action={
          order.isError ? (
            <Button size="sm" variant="outlined" onClick={() => void order.refetch()}>
              {tp.retry}
            </Button>
          ) : (
            <Button size="sm" variant="outlined" onClick={() => void navigate(worklistPath())}>
              {tp.back}
            </Button>
          )
        }
      >
        {order.isError ? undefined : tp.notFoundDescription}
      </AlertBanner>
    );
  }
  if (selectedOrders.length > 1) return <MultiOrderPlanning orderNumbers={selectedOrders} />;
  return <ProcessWorkspace key={order.data.productionOrderId} order={order.data} />;
};
