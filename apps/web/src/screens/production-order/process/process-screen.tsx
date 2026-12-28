import { AlertBanner, Button, Icon, SkeletonText, Tabs, useToast } from '@crefle/web-ui';
import { createIdempotencyKey, type ApiError } from '@omf-mes/api-client';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { localName } from '../../../patterns/master-name';
import { InternalOrderLinkDialog } from '../internal-order-dialog';
import type { ReleaseAttempt } from '../release-runner';
import { displayErpOrderNo } from '../types';
import { manualPlanDefaults, recommendedPlanDate } from './manual-plan-defaults';
import { MultiOrderPlanning } from './multi-order-planning';

import { ActionBar } from '../../../patterns/action-bar';
import { useApiClient } from '../../../patterns/api-context';
import { SaveErrorBanner } from '../../../patterns/master';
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
import { useSettings as useReplenishmentSettings } from '../../production-warehouse-replenishment/queries';
import { useRoutingOperations } from '../../routing/queries';
import { useProductionOrderCodeNames } from '../code-names';
import { useItemCodeNames, useItemDefaultLotSize } from '../item-lookups';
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
import { OrderPlanUnconfirm } from './order-plan-unconfirm';
import { PlanAddDialog } from './plan-add-dialog';
import { planQuantities } from './plan-quantities';
import { deletePlan, runPlanStep } from './plan-runner';
import { PlanStep } from './plan-step';
import { lineShiftTakenMessage, slotHolderText, usePlanSlotConflicts } from './line-day-plans';
import { planProcessIdsOf, usePlanShifts } from './plan-shifts';
import {
  isPastPlanningDate,
  pastPlanningDateMessage,
  pastUnreleasedPlans,
  validatePlanningDraft,
} from './planning-date-policy';
import { ReleaseMaterials, materialCheckOf, useReleaseMaterials } from './release-materials';
import { ReleaseResult, isReleasedWorkOrder } from './release-result';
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
import { useOrderedLines } from './process-lines';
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
import { WorkOrderOverview } from './work-order-overview';

const t = messages.erpWorkOrderFlow;
const tp = t.process;
const ts = messages.erpWoAssign.screen;

type ScreenStep = ProcessStepKey | 'done';

const PLAN_FIELD_NAMES: Partial<Record<ProductionPlanDraftField, string>> = {
  planDate: tp.plan.columns.planDate,
  plannedQty: tp.plan.columns.plannedQty,
  plannedLineId: tp.plan.columns.line,
  plannedShiftId: tp.plan.columns.shift,
  bomId: tp.master.bom,
  routingId: tp.master.routing,
};
const MASTER_FIELD_KIND: Partial<Record<ProductionPlanDraftField, 'bom' | 'routing'>> = {
  bomId: 'bom',
  routingId: 'routing',
};
const STARTED_WORK_ORDER_STATUSES = new Set(['IN_PROGRESS', 'SUSPENDED', 'COMPLETED', 'CLOSED']);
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
  const itemLotSize = useItemDefaultLotSize(order.itemId, order.uomId);
  const stepName = (key: ProcessStepKey) => tp.steps[key];

  const boms = useBomReferenceQuery(order.itemId);
  const lines = useProductionLineReferenceQuery(order.plantId);
  const editor = useProductionPlanEditorSession(order.productionOrderId);
  const allWorkOrders = useAllOrderWorkOrders(order.productionOrderId);
  const liveWorkOrders = (allWorkOrders.data ?? []).filter(
    (work) => work.statusCode !== 'CANCELLED',
  );
  const releasedWorkOrders = liveWorkOrders.filter(isReleasedWorkOrder);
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
  const confirmedQty =
    order.confirmedPlanQty ?? confirmedPlans.reduce((sum, entry) => sum + entry.plannedQty, 0);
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
  const planProcessIds =
    operations.data === undefined ? undefined : planProcessIdsOf(operations.data.items);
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

  const { change } = editor;
  useEffect(() => {
    if (boms.isPending || boms.isError) return;
    editor.rows.forEach((row) => {
      if (row.confirmed || row.isPending) return;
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
    name: localName(line.lineName, line.nameVi),
  }));
  const activePlanLines = planLines.filter(
    (line) => lines.data?.items.find((item) => item.productionLineId === line.id)?.isActive,
  );
  const { lines: orderedLines } = useOrderedLines(
    order.plantId ?? null,
    order.itemId,
    (operations.data?.items ?? []).map((operation) => operation.processId),
    activePlanLines,
  );
  const lineName = (lineId: number | null) => {
    const line = planLines.find((entry) => entry.id === lineId);
    return line === undefined ? null : named(line.name, line.code);
  };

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

  const defaultLots = useDefaultLotSizes(unreleased.data ?? []);
  const issueDates = useReleaseIssueDates(unreleased.data ?? [], order.plantId);
  const [lotSizeTexts, setLotSizeTexts] = useState<Record<number, string>>({});
  const [failures, setFailures] = useState<ReleaseFailure[]>([]);
  const [materialReadiness, setMaterialReadiness] = useState<ReadinessNotice | null>(null);
  const replenishment = useReplenishmentSettings(order.plantId ?? null);
  const autoReplenishOff =
    replenishment.data !== undefined &&
    (!replenishment.data.serverEnabled ||
      !replenishment.data.warehouses.some((warehouse) => warehouse.autoEnabled));
  const [releasing, setReleasing] = useState(false);
  const releaseKeys = useRef(new Map<string, string>());
  const releaseLines =
    unreleased.data === undefined
      ? undefined
      : toReleaseLines(unreleased.data, lotSizeTexts, defaultLots);
  const missingLotLine = releaseLines?.find((line) => line.lotSize === null);
  const missingLot = missingLotLine?.workOrder.workOrderNo ?? null;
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

  const [step, setStep] = useState<ScreenStep | null>(null);
  const [releaseSelectedId, setReleaseSelectedId] = useState<number | null>(null);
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
    !planDirty &&
    !distributionDirty &&
    !assignDirty &&
    !lotDirty;
  const startedWorkOrderCount = liveWorkOrders.filter((work) =>
    STARTED_WORK_ORDER_STATUSES.has(work.statusCode),
  ).length;
  const unconfirmBlockedReason =
    cancellation.data?.unconfirmPlansBlock?.message ??
    (startedWorkOrderCount > 0
      ? messages.erpWoPlanning.unconfirm.blockedByStarted(startedWorkOrderCount)
      : null);
  const unconfirmBlockedAction =
    !canUnconfirm &&
    confirmedPlans.length > 0 &&
    cancellation.isSuccess &&
    cancellation.data.canUnconfirmPlans === false &&
    unconfirmBlockedReason !== null ? (
      <span className="erp-wo-unconfirm-blocked">
        <span role="note">{unconfirmBlockedReason}</span>
        <Button variant="outlined" disabled>
          {messages.erpWoPlanning.unconfirm.button}
        </Button>
      </span>
    ) : null;
  const unconfirmAction = canUnconfirm ? (
    <OrderPlanUnconfirm
      orderId={order.productionOrderId}
      onDone={async () => {
        await invalidateFlow(queryClient);
        await queryClient.invalidateQueries({
          queryKey: ['production-order-proposal-audit', String(order.productionOrderId)],
        });
        setReleaseAttempts([]);
        setMaterialReadiness(null);
        setFailures([]);
        setCompletedView('release');
        setStep('plan');
        toast.show({
          variant: 'success',
          description: ts.reopened,
        });
      }}
    />
  ) : null;
  const afterPostpone = async (count: number) => {
    await invalidateFlow(queryClient);
    await queryClient.invalidateQueries({
      queryKey: ['production-order-proposal-audit', String(order.productionOrderId)],
    });
    toast.show({ variant: 'success', description: messages.erpWoPlanning.postpone.done(count) });
  };
  const alreadyReleased =
    !loading &&
    plan.complete &&
    (unreleased.data?.length ?? 0) === 0 &&
    (order.liveWorkOrderCount ??
      allWorkOrders.data?.filter((work) => work.statusCode !== 'CANCELLED').length ??
      0) > 0;
  const hasReleased = (allWorkOrders.data ?? []).some((entry) =>
    ['RELEASED', 'IN_PROGRESS', 'COMPLETED', 'CLOSED'].includes(entry.statusCode),
  );
  useEffect(() => {
    if (step !== null || loading) return;
    setStep(
      alreadyReleased || hasReleased
        ? 'done'
        : initialStep && canEnter(initialStep, judgments)
          ? initialStep
          : planFacts.length === 0
            ? 'master'
            : firstOpenStep(judgments),
    );
  }, [alreadyReleased, hasReleased, initialStep, judgments, loading, planFacts.length, step]);
  useEffect(() => {
    if (step === 'assign' && assignSelected === null && !assignCleared) {
      const first = firstBlocked ?? unreleased.data?.[0];
      if (first !== undefined) setAssignSelected(first.workOrderId);
    }
  }, [assignCleared, assignSelected, firstBlocked, step, unreleased.data]);

  const plansUpdatedAt = editor.plans.dataUpdatedAt;
  useEffect(() => {
    if (plansUpdatedAt === 0) return;
    void queryClient.invalidateQueries({
      queryKey: worklistKeys.byNumber(order.productionOrderNo),
    });
  }, [order.productionOrderNo, plansUpdatedAt, queryClient]);

  const derivedBase = deriveWorklistState(order);
  const derived =
    expiredPlans.length > 0
      ? { ...derivedBase, state: 'ACTION_REQUIRED' as const }
      : derivedBase.state === 'ACTION_REQUIRED' &&
          order.autoPlan?.status === 'NEEDS_REVIEW' &&
          unconfirmedRows.some((row) => row.draft.plannedLineId === '') &&
          !derivedBase.reasons.some((reason) => reason.code === 'LINE_UNKNOWN')
        ? { ...derivedBase, reasons: [{ code: 'LINE_UNKNOWN' }, ...derivedBase.reasons] }
        : derivedBase;
  const remainingToPlan = planQuantities(
    order.orderQty,
    order.confirmedPlanQty,
    editor.rows,
  ).remaining;
  const canPlanMore =
    hasReleased &&
    derivedBase.state === 'ACTION_REQUIRED' &&
    (remainingToPlan > 0 || unconfirmedRows.length > 0);
  const releaseShowsResult = hasReleased && !canEnter('release', judgments);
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

  const guidance =
    step === 'done'
      ? { text: '' }
      : step === 'release'
        ? releaseGuidance
        : judgments[step].guidance;
  const remainingLink =
    step === 'plan' && invalidRow?.master === 'bom' ? (
      <Link className="action-link-button" to="/system/erp-data/boms">
        {tp.links.bom}
      </Link>
    ) : step === 'release' && missingLot !== null && missingLotItemId !== null ? (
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

  const unsavedIn = (key: ScreenStep): boolean =>
    key === 'plan'
      ? planDirty || distributionDirty
      : key === 'assign'
        ? assignDirty
        : key === 'release' && lotDirty;
  const enterStep = (key: ProcessStepKey) => {
    if (key === 'release' && releaseShowsResult) {
      setCompletedView('release');
      setStep('done');
      return;
    }
    setStep(key);
  };
  const goTo = (key: string) => {
    if (step === 'done' && !(key === 'plan' && canPlanMore)) {
      setCompletedView(key as ProcessStepKey);
      return;
    }
    if (key !== step && unsavedIn(step)) {
      setPendingStep(key as ProcessStepKey);
      return;
    }
    enterStep(key as ProcessStepKey);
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
        released: releasedWorkOrders.some(
          (work) => work.productionPlanId === plan.productionPlanId,
        ),
        bomLabel: (() => {
          const bom = bomItems.find((value) => value.bomId === plan.bomId);
          return bom
            ? tp.release.view.revisionLabel(bom.bomCode, bom.bomVersion)
            : `BOM ID ${plan.bomId}`;
        })(),
        routingLabel: (() => {
          const routing = routingItems.find((value) => value.routingId === plan.routingId);
          return routing
            ? tp.release.view.revisionLabel(routing.routingCode, routing.routingVersion)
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
      {...(readOnly
        ? {
            workOrderStatusName: codeNames.workOrderStatus,
            onWorkOrderCancelled: async (workOrderNo: string) => {
              await invalidateFlow(queryClient);
              toast.show({
                variant: 'success',
                description: tp.release.view.cancel.done(workOrderNo),
              });
            },
          }
        : {})}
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
            released={releasedWorkOrders.length > 0}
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
              processIds={planProcessIds}
              confirmedAction={
                confirmedPlans.length > 0
                  ? (unconfirmAction ?? (canPlanMore ? undefined : unconfirmBlockedAction))
                  : undefined
              }
              onPostponed={afterPostpone}
              postponeDisabled={
                planBusy || planDirty || distributionDirty || assignDirty || lotDirty
              }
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
                !draftBomId ? ts.bomCheck : !routingId ? ts.routingCheck : undefined
              }
              confirmedActionBeside={
                editor.rows.some((row) => !row.confirmed) || remainingToPlan > 0
              }
              slotConflictOf={(row) => {
                const by = slots.conflicts.get(row.key);
                return by === undefined
                  ? undefined
                  : ts.changeSlot(
                      lineShiftTakenMessage(
                        row.draft.planDate,
                        slotLineName(row.draft.plannedLineId),
                        planShifts.shiftName(row.draft.plannedShiftId),
                        by,
                      ),
                    );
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
              supply={order}
              uomLabel={uomLabelOf(order.uomId)}
              plantId={order.plantId}
              lines={planLines}
              statusNameOf={codeNames.productionPlanStatus}
              disabled={step === 'done' || planBusy || !master.complete}
              failures={planFailures}
              addDisabled={remainingToPlan <= 0}
              onAdd={() => setAddOpen(true)}
              distributionStartDate={recommendedPlanDate(order.plannedStartDate, plantToday())}
              distributionLines={orderedLines}
              distributionDecimalScale={uoms.decimalScaleOf?.(order.uomId)}
              distributionLotSize={itemLotSize}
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
                    {ts.checkPlanDate}
                  </Button>
                }
              />
            )}
            <ReleaseResult
              focusedWorkOrderId={releaseSelectedId}
              focusCleared={releaseCleared}
              plans={planFacts}
              workOrders={inReleaseListOrder(liveWorkOrders)}
              pending={allWorkOrders.isPending}
              failed={allWorkOrders.isError}
              attempts={releaseAttempts}
              readiness={materialReadiness}
              autoReplenishOff={autoReplenishOff}
              uomLabelOf={uomLabelOf}
              lineNameOf={(id) =>
                id === null ? tp.release.unassigned : (lineName(id) ?? `ID ${id}`)
              }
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

  const releaseNavigationOrders = inReleaseListOrder(
    step === 'done' ? liveWorkOrders : (releaseLines ?? []).map((line) => line.workOrder),
  );
  const releaseNavigationIndex = releaseCleared
    ? -1
    : Math.max(
        0,
        releaseNavigationOrders.findIndex((row) => row.workOrderId === releaseSelectedId),
      );
  const releaseNavigation = (
    <div
      className="erp-release-work-order-navigation"
      role="group"
      aria-label={tp.release.navigation}
    >
      <Button
        variant="outlined"
        disabled={releasing || releaseNavigationOrders.length === 0 || releaseNavigationIndex <= 0}
        onClick={() =>
          selectRelease(releaseNavigationOrders[releaseNavigationIndex - 1]?.workOrderId ?? null)
        }
      >
        {tp.release.prevWorkOrder}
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
        {tp.release.nextWorkOrder}
      </Button>
    </div>
  );
  const primary = (() => {
    if (step === 'done') {
      return (
        <>
          <Button variant="outlined" onClick={() => void navigate(worklistPath(lastSearch))}>
            {tp.release.view.toWorklist}
          </Button>
          {canPlanMore && (
            <Button onClick={() => goTo('plan')}>
              {remainingToPlan > 0
                ? tp.release.view.planRemaining
                : messages.erpWorkOrderFlow.bulk.plan}
            </Button>
          )}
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
            ? tp.release.view.title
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
              ...(order.producedQty === undefined || order.openWorkOrderQty === undefined
                ? {}
                : {
                    producedQty: formatQty(order.producedQty),
                    openQty: formatQty(order.openWorkOrderQty),
                  }),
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
        order.isMesInternal ? (
          <div className="production-order-head-actions">
            {order.isMesInternal ? (
              <PopoverButton
                className="production-order-more"
                trigger={
                  <>
                    {ts.more} <Icon name="expand_more" size={16} aria-hidden />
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
                    {order.erpOrderNo ? ts.erpLinkInfo : ts.erpLink}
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
            disabled:
              step !== 'done' &&
              !canEnter(entry.key as ProcessStepKey, judgments) &&
              !(entry.key === 'release' && releaseShowsResult),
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
              ? ts.distributionDirty
              : step === 'master' && master.complete
                ? tp.master.checked
                : (guidance?.text ?? null)
          }
          remainingLink={step === 'master' && master.complete ? undefined : remainingLink}
          remainingId={remainingId}
          leading={
            step === 'done' ? (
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
            enterStep(next);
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
              lotSize: itemLotSize,
              lines: orderedLines,
              ...(planProcessIds === undefined ? {} : { processIds: planProcessIds }),
              defaults: manualPlanDefaults(
                order,
                editor.rows,
                orderedLines,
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
