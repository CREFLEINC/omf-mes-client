import { messages } from '@omf-mes/i18n';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertBanner,
  Button,
  type Column,
  Dialog,
  EmptyState,
  Icon,
  SkeletonText,
  Tabs,
} from '@crefle/web-ui';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { ActionBar } from '../../../patterns/action-bar';
import { useApiClient } from '../../../patterns/api-context';
import { CutHint } from '../../../patterns/cut-hint';
import { ItemSpecEntry, itemSpecColumn } from '../../../patterns/item-spec';
import { ListTable } from '../../../patterns/list-table';
import { localName } from '../../../patterns/master-name';
import { plantToday } from '../../../patterns/plant-time';
import { PaneListHead } from '../../../patterns/po-board';
import { Select } from '../../../patterns/select';
import { useProductionPlanEditorSession } from '../../production-plan/editor-session';
import type {
  NewProductionPlanDefaults,
  ProductionPlanEditorStateRow,
} from '../../production-plan/editor-state';
import {
  useBomReferenceQuery,
  useRoutingReferenceQuery,
  useProductionLineReferenceQuery,
} from '../../production-plan/reference-queries';
import { useRoutingOperations } from '../../routing/queries';
import { useProductionOrderCodeNames } from '../code-names';
import { displayErpOrderNo } from '../types';
import { useProductionOrderByNumber } from '../worklist-queries';
import { useItemCodeNames, useItemDefaultLotSize } from '../item-lookups';
import { useUomReferenceLookup } from '../reference-lookups';
import { invalidateFlow, apiErrorText } from '../release-runner';
import { worklistPath } from '../worklist-filters';
import type { ProductionOrderFact } from '../types';
import {
  AdjustableLayout,
  useAdjustableCollapse,
  useAdjustableLayoutTools,
  useAdjustableOrientation,
} from './adjustable-layout';
import { MasterDetails } from './master-details';
import { automaticBomId, automaticRoutingId } from './master-step';
import { PlanAddDialog } from './plan-add-dialog';
import { PlanCreationTools } from './plan-creation-tools';
import { planQuantities } from './plan-quantities';
import { PlanStep, type PlanLine } from './plan-step';
import { useOrderedLines } from './process-lines';
import { lineShiftTakenMessage, usePlanSlotConflicts } from './line-day-plans';
import { planProcessIdsOf, usePlanShifts } from './plan-shifts';
import { deletePlan, runPlanStep } from './plan-runner';
import { manualPlanDefaults } from './manual-plan-defaults';
import { PlanViewSwitch } from './plan-view-switch';
import {
  isPastPlanningDate,
  pastPlanningDateMessage,
  pastUnreleasedPlans,
  validatePlanningDraft,
} from './planning-date-policy';
import { judgeAssign } from './process-model';
import { formatQty } from './process-model';
import { isReleasedWorkOrder } from './release-result';
import { useAllOrderWorkOrders, useUnreleasedWorkOrders, useWorkOrderReadiness } from './queries';
import {
  bottleneckCycle,
  cycleOperationsOf,
  type CycleOperation,
  type StandardCycle,
} from './segmented-distribution-model';
import { DistributionControls } from './distribution-controls';

import { LeaveGuard, DiscardDialog } from './leave-guard';
import { ProcessWorkspace } from './process-screen';
import { WorkOrderOverview, receiptWarehouseLabel } from './work-order-overview';

type Editor = ReturnType<typeof useProductionPlanEditorSession>;
interface Controller {
  order: ProductionOrderFact;
  item: string;
  itemCode: string;
  itemName: string;
  itemGroupCode: string | null;
  unit: string;
  decimalScale?: number;
  lotSize: number | null;
  editor: Editor;
  defaults: NewProductionPlanDefaults;
  lines: PlanLine[];
  ready: boolean;
  releaseReady: boolean;
  pastConfirmedPlanIds: number[];
  hasPastPlans: boolean;
  operations: string[];
  bottleneckCycle?: StandardCycle | null;
  cycleOperations?: CycleOperation[];
  processIds?: number[];
  bomId: string;
  routingId: string;
  locked: boolean;
  released: boolean;
  bomOptions: { value: string; label: string }[];
  routingOptions: { value: string; label: string; isDefault?: boolean; period?: string }[];
  onRoutingChange: (value: string) => void;
}

const ui = messages.erpWorkOrderFlow.process.plan.workspace;
const qtyNames = messages.erpWorkOrderFlow.list.columns;
const m = messages.erpWoPlanning.multi;
const c = messages.erpWoPlanning.common;
const steps = messages.erpWorkOrderFlow.process.steps;

const oneLine = (text: string) => (
  <CutHint className="cut-hint-text" text={text}>
    {text}
  </CutHint>
);

const ErpWorkOrderList = ({
  entries,
  selected,
  disabled,
  showReadiness = false,
  onSelect,
  onUnpick,
}: {
  entries: Controller[];
  selected: string;
  disabled: boolean;
  showReadiness?: boolean;
  onSelect: (value: string) => void;
  onUnpick?: () => void;
}) => {
  const side = useAdjustableOrientation() === 'side';
  const collapse = useAdjustableCollapse();
  const layoutTools = useAdjustableLayoutTools();
  const columns: Column<Controller>[] = [
    {
      key: 'number',
      header: m.orderNo,
      width: '168px',
      align: 'center',
      render: (entry) => displayErpOrderNo(entry.order),
    },
    ...(entries.some(
      (entry) =>
        !entry.order.isMesInternal &&
        entry.order.erpOrderNo &&
        entry.order.erpOrderNo !== entry.order.productionOrderNo,
    )
      ? [
          {
            key: 'erpNo',
            header: m.erpNo,
            width: '168px',
            align: 'center' as const,
            render: (entry: Controller) =>
              (!entry.order.isMesInternal && entry.order.erpOrderNo) || '—',
          },
        ]
      : []),
    { key: 'itemCode', header: c.itemCode, width: '136px', render: (entry) => entry.itemCode },
    {
      key: 'itemName',
      header: c.itemName,
      width: '220px',
      render: (entry) => oneLine(entry.itemName),
    },
    itemSpecColumn((row) => ({ itemId: row.order.itemId })),
    ...(entries.some((entry) => entry.itemGroupCode)
      ? [
          {
            key: 'itemGroup',
            header: m.itemGroup,
            width: '112px',
            align: 'center' as const,
            render: (entry: Controller) => entry.itemGroupCode || '—',
          },
        ]
      : []),
    {
      key: 'quantity',
      header: m.orderQty,
      align: 'center',
      width: '112px',
      render: (entry) => `${entry.order.orderQty} ${entry.unit}`,
    },
    {
      key: 'receiptWarehouse',
      header: m.receiptWarehouse,
      width: '180px',
      render: (entry) => oneLine(receiptWarehouseLabel(entry.order)),
    },
    ...(entries.some((entry) => entry.order.dueDate)
      ? [
          {
            key: 'dueDate',
            header: m.dueDate,
            align: 'center' as const,
            width: '112px',
            render: (entry: Controller) => entry.order.dueDate || '—',
          },
        ]
      : []),
    ...(showReadiness
      ? [
          {
            key: 'readiness',
            header: m.readiness,
            width: '120px',
            align: 'center' as const,
            render: (entry: Controller) => (entry.ready ? ui.readinessDone : ui.readinessRequired),
          },
        ]
      : []),
  ];
  return (
    <aside className="pane po-board-pane erp-wo-order-table-pane" aria-label={m.orderList}>
      {collapse === null ? (
        <h2 className="pane-title">
          {m.orderList} <span className="field-note">{c.count(entries.length)}</span>
        </h2>
      ) : (
        <PaneListHead title={m.orderList} collapse={collapse}>
          {layoutTools}
        </PaneListHead>
      )}
      <ListTable
        label={m.orderList}
        columns={side ? columns.slice(0, 1) : columns}
        rows={entries}
        getRowId={(entry) => entry.order.productionOrderNo}
        storageKey={`omf-mes:work-planning:erp-wo-list-columns:v2:${side ? 'side' : 'stack'}`}
        minWidth={side ? '10.5rem' : '72rem'}
        pick={{
          columnKey: 'number',
          currentId: selected,
          label: (entry) => m.pick(displayErpOrderNo(entry.order)),
          canPick: () => !disabled,
          onPick: (entry) => {
            if (!disabled) onSelect(entry.order.productionOrderNo);
          },
          onUnpick:
            onUnpick === undefined
              ? undefined
              : () => {
                  if (!disabled) onUnpick();
                },
        }}
      />
    </aside>
  );
};

const ErpWorkOrderInformation = ({
  entry,
  showReadiness = false,
}: {
  entry: Controller;
  showReadiness?: boolean;
}) => {
  const orientation = useAdjustableOrientation();
  if (orientation === 'stack') return null;
  return (
    <section className="erp-wo-order-information" aria-label={m.currentOrderInfo}>
      <h2 className="pane-title">{m.orderDetail}</h2>
      <WorkOrderOverview
        order={entry.order}
        item={{
          itemCode: entry.itemCode,
          itemName: entry.itemName,
        }}
        unitLabel={entry.unit}
      />
      {showReadiness && (
        <dl className="erp-wo-readiness">
          <div>
            <dt>{m.readiness}</dt>
            <dd>{entry.ready ? ui.readinessDone : ui.readinessRequired}</dd>
          </div>
        </dl>
      )}
    </section>
  );
};

const OrderSession = ({
  number,
  publish,
}: {
  number: string;
  publish: (id: string, value: Controller) => void;
}) => {
  const order = useProductionOrderByNumber(number);
  if (order.isPending) return <SkeletonText lines={2} />;
  if (order.isError || !order.data)
    return (
      <AlertBanner
        variant="error"
        title={m.orderLoadFailed}
        action={<Button onClick={() => void order.refetch()}>{c.retry}</Button>}
      />
    );
  return <ReadyOrderSession order={order.data} publish={publish} />;
};

const ReadyOrderSession = ({
  order,
  publish,
}: {
  order: ProductionOrderFact;
  publish: (id: string, value: Controller) => void;
}) => {
  const editor = useProductionPlanEditorSession(order.productionOrderId);
  const allWorkOrders = useAllOrderWorkOrders(order.productionOrderId);
  const boms = useBomReferenceQuery(order.itemId);
  const routings = useRoutingReferenceQuery(
    order.itemId,
    !editor.rows.some((row) => row.confirmed),
  );
  const lines = useProductionLineReferenceQuery(order.plantId);
  const item = useItemCodeNames([order.itemId]).get(order.itemId);
  const units = useUomReferenceLookup();
  const codeNames = useProductionOrderCodeNames();
  const revisionLabels = JSON.stringify(
    [...(boms.data?.items ?? []), ...(routings.data?.items ?? [])].map((item) =>
      codeNames.masterVersionStatus(item.statusCode),
    ),
  );

  const unit = units.entries.find((entry) => entry.value === String(order.uomId))?.label ?? '';
  const decimalScale = units.decimalScaleOf?.(order.uomId);
  const lotSize = useItemDefaultLotSize(order.itemId, order.uomId);
  const [routing, setRouting] = useState<string | null>(null);
  const first = editor.rows[0];
  const draftBomId = String(automaticBomId(boms.data?.items ?? []) ?? '');
  const confirmed = editor.rows.find((row) => row.confirmed);
  const bomId = confirmed?.draft.bomId ?? draftBomId;
  useEffect(() => {
    if (boms.isPending || boms.isError) return;
    editor.rows
      .filter((row) => !row.confirmed && !row.isPending && row.draft.bomId !== draftBomId)
      .forEach((row) => editor.change(row.key, 'bomId', draftBomId));
  }, [draftBomId, editor.rows, editor.change, boms.isPending, boms.isError]);
  const routingId =
    routing ??
    first?.draft.routingId ??
    String(automaticRoutingId(routings.data?.items ?? []) ?? '');
  const itemLabel = item ? `${item.itemName} (${item.itemCode})` : displayErpOrderNo(order);
  const locked = editor.rows.some((row) => row.confirmed);
  const rows = editor.rows;
  const released = (allWorkOrders.data ?? []).some(isReleasedWorkOrder);
  const unreleased = useUnreleasedWorkOrders(order.productionOrderId);
  const readiness = useWorkOrderReadiness(unreleased.data);
  const releaseReady = judgeAssign(
    {
      loading: unreleased.isPending || readiness === undefined,
      pending: unreleased.data?.length ?? 0,
      blocked: readiness?.filter((row) => !row.ready).length ?? 0,
      unsaved: null,
      firstBlocked: null,
    },
    steps.release,
  ).complete;
  const operations = useRoutingOperations(routingId ? Number(routingId) : null);
  const { lines: orderedLines, version: lineOrderVersion } = useOrderedLines(
    order.plantId ?? null,
    order.itemId,
    (operations.data?.items ?? []).map((operation) => operation.processId),
    (lines.data?.items ?? [])
      .filter((line) => line.isActive)
      .map((line) => ({
        id: line.productionLineId,
        code: line.lineCode,
        name: localName(line.lineName, line.nameVi),
      })),
  );
  const operationNames = (operations.data?.items ?? []).map((operation) => operation.operationName);

  const ready =
    editor.isHydrated &&
    !boms.isPending &&
    !routings.isPending &&
    !boms.isError &&
    !routings.isError &&
    !lines.isError &&
    (locked ||
      (boms.data?.items.some((item) => String(item.bomId) === bomId) === true &&
        routings.data?.items.some((item) => String(item.routingId) === routingId) === true)) &&
    !!lines.data &&
    !allWorkOrders.isPending &&
    !allWorkOrders.isError;
  const defaults = manualPlanDefaults(
    order,
    rows,
    orderedLines,
    { bomId: draftBomId, routingId },
    plantToday(),
  );
  useEffect(() => {
    publish(order.productionOrderNo, {
      order,
      item: itemLabel,
      itemCode: item?.itemCode ?? '—',
      itemName: item?.itemName ?? '—',
      itemGroupCode: item?.erpItemGroupCode ?? null,
      unit,
      decimalScale,
      lotSize,
      editor,
      defaults,
      lines: orderedLines,
      ready,
      releaseReady,
      hasPastPlans: pastUnreleasedPlans(rows, allWorkOrders.data ?? []).length > 0,
      pastConfirmedPlanIds: pastUnreleasedPlans(rows, allWorkOrders.data ?? []).flatMap((row) =>
        row.confirmed && row.productionPlanId !== null ? [row.productionPlanId] : [],
      ),
      operations: operationNames,
      bottleneckCycle:
        operations.data === undefined ? undefined : bottleneckCycle(operations.data.items),
      ...(operations.data === undefined
        ? {}
        : {
            cycleOperations: cycleOperationsOf(operations.data.items),
            processIds: planProcessIdsOf(operations.data.items),
          }),
      bomId,
      routingId,
      locked,
      released,
      bomOptions: (boms.data?.items ?? []).map((item) => ({
        value: String(item.bomId),
        label: messages.erpWorkOrderFlow.process.master.revision(
          item.bomCode,
          item.bomVersion,
          codeNames.masterVersionStatus(item.statusCode),
        ),
      })),
      routingOptions: (routings.data?.items ?? []).map((item) => ({
        value: String(item.routingId),
        label: messages.erpWorkOrderFlow.process.master.revision(
          item.routingCode,
          item.routingVersion,
          codeNames.masterVersionStatus(item.statusCode),
        ),
        isDefault: item.isDefault,
        period: messages.erpWorkOrderFlow.process.master.effective(
          item.effectiveFrom ?? '',
          item.effectiveTo ?? messages.erpWorkOrderFlow.process.master.periodOpen,
        ),
      })),
      onRoutingChange: (value) => {
        setRouting(value);
        rows
          .filter((row) => !row.confirmed)
          .forEach((row) => editor.change(row.key, 'routingId', value));
      },
    });
  }, [
    order,
    itemLabel,
    item?.itemCode,
    item?.itemName,
    item?.erpItemGroupCode,
    unit,
    decimalScale,
    lotSize,
    rows,
    editor.isHydrated,
    bomId,
    draftBomId,
    routingId,
    ready,
    releaseReady,
    revisionLabels,
    allWorkOrders.data,
    operations.data,
    lines.data,
    lineOrderVersion,
    boms.data,
    routings.data,
    publish,
  ]);
  if (boms.isError || routings.isError || lines.isError)
    return <AlertBanner variant="error" title={m.masterLoadFailed(displayErpOrderNo(order))} />;
  return null;
};

export const MultiOrderPlanning = ({ orderNumbers }: { orderNumbers: string[] }) => {
  const { client } = useApiClient();
  const codeNames = useProductionOrderCodeNames();
  const contextUnits = useUomReferenceLookup();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const remainingId = useId();
  const [executionDirty, setExecutionDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [controllers, setControllers] = useState<Record<string, Controller>>({});
  const publish = useCallback(
    (id: string, value: Controller) => setControllers((current) => ({ ...current, [id]: value })),
    [],
  );
  const [stage, setStage] = useState('master');
  const [masterFocus, setMasterFocus] = useState(orderNumbers[0] ?? '');
  const [masterCleared, setMasterCleared] = useState(false);
  const [planView, setPlanView] = useState('week');
  const [distributionDirty, setDistributionDirty] = useState(false);
  const [focus, setFocus] = useState(orderNumbers[0] ?? '');
  const [addRequest, setAddRequest] = useState(0);
  const inspectSelectedPlan = useCallback((key: string) => {
    const number = key.split('::')[0];
    if (number) setFocus(number);
  }, []);
  const [requested, setRequested] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [hasConflict, setHasConflict] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const [results, setResults] = useState<string[]>([]);
  const running = useRef(false);
  const entries = orderNumbers.flatMap((number) =>
    controllers[number] ? [controllers[number]!] : [],
  );
  const allReady = entries.length === orderNumbers.length && entries.every((entry) => entry.ready);
  const plants = new Set(entries.map((entry) => entry.order.plantId));
  const units = new Set(entries.map((entry) => entry.order.uomId));
  const target = controllers[focus];
  const combined = entries.flatMap((entry) =>
    entry.editor.rows.map((row) => ({
      ...row,
      key: `${entry.order.productionOrderNo}::${row.key}`,
    })),
  );
  const ownerOf = (key: string) => controllers[key.split('::')[0] ?? ''];
  const originalKey = (key: string) => key.slice(key.indexOf('::') + 2);
  const planShifts = usePlanShifts();
  const slots = usePlanSlotConflicts(
    combined.map((row) => {
      const owner = ownerOf(row.key);
      return {
        key: row.key,
        planDate: row.draft.planDate,
        plannedLineId: row.draft.plannedLineId,
        plannedShiftId: row.draft.plannedShiftId,
        by: owner ? displayErpOrderNo(owner.order) : '',
        label: row.planNo ?? `${row.draft.planDate} / ${row.draft.plannedQty}`,
        editable: !row.confirmed,
      };
    }),
    entries.flatMap((entry) => (entry.order.plantId == null ? [] : [entry.order.plantId])),
    entries.map((entry) => entry.order.productionOrderId),
  );
  const slotMessage = (row: (typeof combined)[number]) => {
    const by = slots.conflicts.get(row.key);
    if (by === undefined) return undefined;
    const owner = ownerOf(row.key);
    const lineName =
      owner?.lines.find((line) => String(line.id) === row.draft.plannedLineId)?.name ?? '';
    return messages.erpWoPlanning.slots.changeHint(
      lineShiftTakenMessage(
        row.draft.planDate,
        lineName,
        planShifts.shiftName(row.draft.plannedShiftId),
        by,
      ),
    );
  };
  const slotTakenRow = combined.find((row) => slots.conflicts.has(row.key));
  const slotBlocked = slotTakenRow !== undefined || slots.checking || slots.failed;
  const slotGuidance =
    slotTakenRow !== undefined
      ? `${ownerOf(slotTakenRow.key) ? `${displayErpOrderNo(ownerOf(slotTakenRow.key)!.order)} / ` : ''}${slotMessage(slotTakenRow)}`
      : slots.failed
        ? messages.erpWorkOrderFlow.process.remaining.slotCheckFailed
        : slots.checking
          ? messages.erpWorkOrderFlow.process.remaining.slotChecking
          : null;
  const dirty = combined.some((row) => row.isDirty);
  const editable = combined.some((row) => !row.confirmed);
  const roundQty = (value: number) => Number(value.toFixed(6));
  const quantitiesOf = (entry: Controller) =>
    planQuantities(entry.order.orderQty, entry.order.confirmedPlanQty, entry.editor.rows);
  const confirmedOf = (entry: Controller) => quantitiesOf(entry).confirmed;
  const draftOf = (entry: Controller) => quantitiesOf(entry).draft;
  const getRemaining = (entry: Controller) => quantitiesOf(entry).remaining;
  const enough =
    allReady &&
    !entries.some((entry) => entry.hasPastPlans) &&
    entries.every(
      (entry) =>
        entry.editor.rows.length > 0 &&
        entry.editor.rows.every((row) => row.confirmed) &&
        Math.abs(confirmedOf(entry) - entry.order.orderQty) < 0.0000001,
    );
  const targetOf = (entry: Controller) =>
    Number(
      requested[entry.order.productionOrderNo] ??
        roundQty(entry.order.orderQty - confirmedOf(entry)),
    );
  const toSchedule = (entry: Controller) =>
    roundQty(Math.max(0, Math.min(getRemaining(entry), targetOf(entry) - draftOf(entry))));
  const validTargets = entries.every(
    (entry) =>
      Number.isFinite(targetOf(entry)) &&
      Math.abs(
        targetOf(entry) * 10 ** (entry.decimalScale ?? 6) -
          Math.round(targetOf(entry) * 10 ** (entry.decimalScale ?? 6)),
      ) < 0.00001 &&
      targetOf(entry) >= 0 &&
      targetOf(entry) <= entry.order.orderQty - confirmedOf(entry),
  );
  const fullyAllocated =
    validTargets &&
    entries.every(
      (entry) =>
        Math.abs(draftOf(entry) - targetOf(entry)) < 0.0000001 &&
        Math.abs(confirmedOf(entry) + draftOf(entry) - entry.order.orderQty) < 0.0000001,
    );
  const confirmInputComplete = combined
    .filter((row) => !row.confirmed)
    .every(
      (row) =>
        !isPastPlanningDate(row.draft.planDate) &&
        row.draft.plannedLineId.trim() !== '' &&
        Object.keys(validatePlanningDraft(row.draft)).length === 0,
    );
  const save = async (doConfirm: boolean) => {
    if (running.current || !allReady) return;
    if (combined.some((row) => !row.confirmed && isPastPlanningDate(row.draft.planDate))) {
      setResults([pastPlanningDateMessage()]);
      return;
    }
    if (doConfirm && entries.some((entry) => entry.hasPastPlans)) {
      setResults([pastPlanningDateMessage()]);
      return;
    }
    if (doConfirm && distributionDirty) {
      setResults([m.applyOrCancelDistribution]);
      return;
    }
    if (doConfirm && !confirmInputComplete) {
      setResults([m.checkInputs]);
      return;
    }
    if (slotGuidance !== null) {
      setResults([slotGuidance]);
      return;
    }
    if (doConfirm && !fullyAllocated) {
      setResults([m.allocateAll]);
      return;
    }
    const invalid = entries.flatMap((entry) =>
      entry.editor.rows
        .filter((row) => !row.confirmed)
        .flatMap((row) => {
          const errors = validatePlanningDraft(row.draft);
          entry.editor.setErrors(row.key, errors);
          return Object.keys(errors).length
            ? [
                m.rowInvalid(
                  `${displayErpOrderNo(entry.order)} / ${row.planNo ?? `${row.draft.planDate} / ${row.draft.plannedQty}`}`,
                ),
              ]
            : [];
        }),
    );
    if (invalid.length) {
      setResults(invalid);
      return;
    }
    running.current = true;
    setBusy(true);
    setResults([]);
    setHasConflict(false);
    const output: string[] = [];
    let failed = false;
    try {
      for (const entry of entries) {
        const result = await runPlanStep(
          client,
          entry.editor.rows,
          {
            productionOrderId: entry.order.productionOrderId,
            uomId: entry.order.uomId,
            shiftStartOf: planShifts.shiftStart,
          },
          doConfirm,
        );
        result.saved.forEach(({ key, plan }) => entry.editor.settle(key, plan));
        result.failures.forEach((failure) => entry.editor.setErrors(failure.key, failure.errors));
        if (result.failures.length) failed = true;
        if (result.failures.some((failure) => failure.error?.kind === 'conflict'))
          setHasConflict(true);
        output.push(
          m.saved(
            displayErpOrderNo(entry.order),
            result.saved.length,
            doConfirm ? result.confirmed : undefined,
          ),
        );
        result.failures.forEach((failure) =>
          output.push(
            `${displayErpOrderNo(entry.order)} / ${failure.key}: ${failure.message ?? m.inputCheck}`,
          ),
        );
      }
    } catch (error) {
      failed = true;
      output.push(error instanceof Error ? error.message : m.checkResult);
    } finally {
      await invalidateFlow(queryClient);
      setResults(output);
      setBusy(false);
      running.current = false;
    }
    if (doConfirm && !failed) {
      setRequested({});
      setFocus(
        entries.find((entry) => entry.editor.rows.length > 0)?.order.productionOrderNo ?? focus,
      );
      setStage('assign');
    }
  };
  const remove = async (row: ProductionPlanEditorStateRow) => {
    const owner = ownerOf(row.key);
    if (!owner || busy) return;
    if (row.productionPlanId !== null) {
      setBusy(true);
      const error = await deletePlan(client, row.productionPlanId, row.versionNo);
      setBusy(false);
      if (error) {
        setResults([`${displayErpOrderNo(owner.order)}: ${apiErrorText(error)}`]);
        return;
      }
    }
    owner.editor.remove(originalKey(row.key));
  };
  const [addInitialOrder, setAddInitialOrder] = useState<string>();
  const quantityColumns: Column<Controller>[] = [
    {
      key: 'number',
      header: 'ERP W/O',
      width: '168px',
      align: 'center',
      render: (entry) => displayErpOrderNo(entry.order),
    },
    { key: 'itemCode', header: c.itemCode, width: '136px', render: (entry) => entry.itemCode },
    {
      key: 'itemName',
      header: c.itemName,
      width: '240px',
      render: (entry) => oneLine(entry.itemName),
    },
    itemSpecColumn((row) => ({ itemId: row.order.itemId })),
    {
      key: 'orderQty',
      header: m.orderQty,
      align: 'center',
      width: '128px',
      render: (entry) => `${formatQty(entry.order.orderQty)} ${entry.unit}`,
    },
    {
      key: 'confirmedQty',
      header: qtyNames.confirmedPlanQty,
      align: 'center',
      width: '128px',
      render: (entry) => `${formatQty(confirmedOf(entry))} ${entry.unit}`,
    },
    {
      key: 'draftQty',
      header: qtyNames.draftPlanQty,
      align: 'center',
      width: '128px',
      render: (entry) => `${formatQty(draftOf(entry))} ${entry.unit}`,
    },
    {
      key: 'remainingQty',
      header: m.remainingQty,
      align: 'center',
      width: '128px',
      render: (entry) => `${formatQty(getRemaining(entry))} ${entry.unit}`,
    },
    {
      key: 'requestedQty',
      header: m.requestedQty,
      align: 'center',
      width: '144px',
      render: (entry) => (
        <input
          className="erp-wo-batch-qty"
          aria-label={m.requestedQtyOf(displayErpOrderNo(entry.order))}
          type="number"
          min="0"
          max={entry.order.orderQty - confirmedOf(entry)}
          value={
            requested[entry.order.productionOrderNo] ?? entry.order.orderQty - confirmedOf(entry)
          }
          disabled={busy}
          onChange={(event) =>
            setRequested((current) => ({
              ...current,
              [entry.order.productionOrderNo]: event.target.value,
            }))
          }
        />
      ),
    },
  ];
  const openPlanAdd = (number?: string) => {
    setAddInitialOrder(number);
    setAddRequest((current) => current + 1);
    setAddOpen(true);
  };
  const moveStage = (value: string) => {
    if (busy || value === stage) return;
    if (value === 'plan' && (!allReady || plants.size !== 1)) return;
    if ((value === 'assign' || value === 'release') && (!enough || dirty || distributionDirty))
      return;
    if (value === 'release' && (!target?.releaseReady || executionDirty)) return;
    if (executionDirty || (stage === 'plan' && distributionDirty))
      setPendingAction(() => () => {
        setExecutionDirty(false);
        setDistributionDirty(false);
        setStage(value);
      });
    else setStage(value);
  };
  return (
    <div className="erp-wo-multi-page">
      <header className="erp-wo-multi-header">
        <Button
          variant="text"
          size="sm"
          leadingIcon={<Icon name="arrow_back" size={18} />}
          onClick={() => void navigate(worklistPath())}
        >
          {messages.erpWorkOrderFlow.process.back}
        </Button>
        <div className="erp-wo-multi-title-row">
          <h1 className="page-title">{messages.erpWorkOrderFlow.process.title}</h1>
          <p>
            {m.selectedOrders} <strong>{c.count(orderNumbers.length)}</strong>
          </p>
        </div>
      </header>
      <Tabs
        className="erp-wo-stage-tabs"
        value={stage}
        onChange={moveStage}

        items={[
          {
            value: 'master',
            label: `1. ${messages.erpWorkOrderFlow.process.steps.master}`,
            content: null,
          },
          {
            value: 'plan',
            label: m.stepLabel(2, steps.plan),
            disabled: !allReady || plants.size !== 1,
            content: null,
          },
          {
            value: 'assign',
            label: m.stepLabel(3, steps.assign),
            disabled: !enough || dirty || distributionDirty,
            content: null,
          },
          {
            value: 'release',
            label: m.stepLabel(4, steps.release),
            disabled:
              !enough || dirty || distributionDirty || executionDirty || !target?.releaseReady,
            content: null,
          },
        ]}
      />
      <div className="erp-wo-multi-body">
        {stage === 'master' && (
          <section className="erp-wo-master-workspace">
            <h2 className="section-title">{messages.erpWorkOrderFlow.process.master.heading}</h2>
            <AdjustableLayout
              storageKey="omf-mes:work-planning:erp-wo-layout"
              collapsible
              count={entries.length}
              label={m.orderListAndDetail}
              ratio={0.25}
              className="erp-wo-master-selection-layout"
            >
              <ErpWorkOrderList
                entries={entries}
                selected={
                  masterCleared
                    ? ''
                    : controllers[masterFocus]
                      ? masterFocus
                      : (entries[0]?.order.productionOrderNo ?? '')
                }
                disabled={busy}
                showReadiness
                onSelect={(value) => {
                  setMasterCleared(false);
                  setMasterFocus(value);
                  setFocus(value);
                }}
                onUnpick={() => setMasterCleared(true)}
              />
              {(() => {
                if (masterCleared)
                  return (
                    <EmptyState
                      size="sm"
                      title={messages.erpWorkOrderFlow.process.master.selectPrompt}
                    />
                  );
                const entry = controllers[masterFocus] ?? entries[0];
                return entry ? (
                  <div
                    className="erp-wo-master-selected"
                    key={entry.order.productionOrderNo}
                    role="region"
                    aria-label={m.selectedOrderDetail}
                  >
                    <ErpWorkOrderInformation entry={entry} showReadiness />
                    <MasterDetails
                      bomId={entry.bomId}
                      routingId={entry.routingId}
                      locked={entry.locked}
                      itemId={entry.order.itemId}
                      options={entry.routingOptions}
                      onRoutingChange={entry.onRoutingChange}
                      disabled={busy}
                      plantId={entry.order.plantId}
                      quantity={entry.order.orderQty}
                      released={entry.released}
                    />
                  </div>
                ) : null;
              })()}
            </AdjustableLayout>
          </section>
        )}

        {stage === 'plan' && target && (
          <>
            <div className="erp-wo-multi-quantity-summary">
              <div className="erp-wo-multi-week-heading">
                <dl className="erp-wo-plan-totals" aria-label={m.selectedQtySummary}>
                  <div>
                    <dt>{m.selectedOrders}</dt>
                    <dd>{c.count(entries.length)}</dd>
                  </div>
                  {units.size === 1 ? (
                    [
                      [m.orderQty, entries.reduce((sum, entry) => sum + entry.order.orderQty, 0)],
                      [
                        qtyNames.confirmedPlanQty,
                        entries.reduce((sum, entry) => sum + confirmedOf(entry), 0),
                      ],
                      [
                        qtyNames.draftPlanQty,
                        entries.reduce((sum, entry) => sum + draftOf(entry), 0),
                      ],
                      [
                        ui.remainingQty,
                        entries.reduce((sum, entry) => sum + getRemaining(entry), 0),
                      ],
                    ].map(([label, value]) => (
                      <div key={String(label)}>
                        <dt>{label}</dt>
                        <dd>
                          {formatQty(roundQty(Number(value)))} {target.unit}
                        </dd>
                      </div>
                    ))
                  ) : (
                    <div>
                      <dt>{m.planQty}</dt>
                      <dd>{m.mixedUnits}</dd>
                    </div>
                  )}
                </dl>
              </div>
            </div>
            <PlanCreationTools
              viewControl={
                <PlanViewSwitch
                  value={planView}
                  onChange={setPlanView}
                  layoutToolsId={`${remainingId}-layout-tools`}
                />
              }
              disabled={busy || !allReady || !validTargets}
              addDisabled={entries.every((entry) => getRemaining(entry) <= 0)}
              onAdd={() => openPlanAdd()}
            >
              <DistributionControls
                orders={entries.map((entry) => ({
                  id: entry.order.productionOrderNo,
                  plantId: entry.order.plantId,
                  label: `${displayErpOrderNo(entry.order)} / ${entry.item}`,
                  unit: entry.unit,
                  decimalScale: entry.decimalScale,
                  lotSize: entry.lotSize,
                  bottleneckCycleTimeSec:
                    entry.bottleneckCycle === undefined
                      ? undefined
                      : (entry.bottleneckCycle?.seconds ?? null),
                  cycleQty: entry.bottleneckCycle?.qty,
                  ...(entry.cycleOperations ? { cycleOperations: entry.cycleOperations } : {}),
                  ...(entry.processIds ? { processIds: entry.processIds } : {}),
                  itemId: entry.order.itemId,
                  cycleTimeUnavailable:
                    Boolean(entry.routingId) && entry.bottleneckCycle === undefined,
                  pending: toSchedule(entry),
                  availableQty: getRemaining(entry),
                  orderNo: displayErpOrderNo(entry.order),
                  itemCode: entry.itemCode,
                  itemName: entry.itemName,
                  lines: entry.lines,
                  startDate: entry.defaults.planDate,
                  lineId: entry.defaults.plannedLineId,
                }))}
                orderIds={entries.map((entry) => entry.order.productionOrderId)}
                existing={entries.flatMap((entry) =>
                  entry.editor.rows.map((row) => ({
                    ...row.draft,
                    owner: entry.order.productionOrderNo,
                    ...(row.productionPlanId === null && !row.confirmed && !row.isPending
                      ? { draftKey: row.key }
                      : {}),
                  })),
                )}
                disabled={busy || !allReady || !validTargets}
                onDirtyChange={setDistributionDirty}
                onApply={(drafts, replace) => {
                  entries.forEach((entry) => {
                    const owner = entry.order.productionOrderNo;
                    for (const item of replace.remove)
                      if (item.owner === owner) entry.editor.remove(item.key);
                    for (const item of replace.update) {
                      if (item.owner !== owner) continue;
                      entry.editor.change(item.key, 'plannedQty', item.plannedQty);
                      if (item.planDateSourceCode)
                        entry.editor.change(
                          item.key,
                          'planDateSourceCode',
                          item.planDateSourceCode,
                        );
                    }
                    const added = drafts.filter((row) => row.owner === owner);
                    if (added.length)
                      entry.editor.addMany(added.map((row) => ({ ...entry.defaults, ...row })));
                  });
                  setPlanView('week');
                }}
              />
            </PlanCreationTools>
          </>
        )}
        {stage === 'plan' && (
          <details className="erp-wo-plan-quantity-settings">
            <summary>{m.qtySettings}</summary>
            <section aria-label={m.selectedOrders} className="pane erp-wo-multi-orders">
              <ListTable
                label={m.qtyTable}
                storageKey="omf-mes:work-planning:erp-wo-quantity-columns:v3"
                columns={quantityColumns}
                rows={entries}
                getRowId={(entry) => entry.order.productionOrderNo}
              />
            </section>
          </details>
        )}
        {stage === 'plan' && entries.some((entry) => quantitiesOf(entry).excess > 0) && (
          <AlertBanner variant="error">
            {entries
              .filter((entry) => quantitiesOf(entry).excess > 0)
              .map((entry) =>
                m.excess(
                  displayErpOrderNo(entry.order),
                  formatQty(quantitiesOf(entry).excess),
                  entry.unit,
                ),
              )
              .join(', ')}
          </AlertBanner>
        )}
        {stage === 'plan' && !validTargets && (
          <AlertBanner variant="warning">{m.requestedQtyHint}</AlertBanner>
        )}
        {plants.size !== 1 && allReady && (
          <AlertBanner variant="warning">{m.samePlantHint}</AlertBanner>
        )}
        {orderNumbers.map((number) => (
          <OrderSession key={number} number={number} publish={publish} />
        ))}

        {stage === 'plan' && target && (
          <div className="erp-wo-multi-plan-week">
            <PlanStep
              processIds={[...new Set(entries.flatMap((entry) => entry.processIds ?? []))]}
              rowProcessIdsOf={(row) => ownerOf(row.key)?.processIds}
              slotConflictOf={slotMessage}
              cycleTimeFor={(row) => {
                const owner = ownerOf(row.key);
                return owner?.routingId === row.draft.routingId ? owner.bottleneckCycle : undefined;
              }}
              currentOrderIds={entries.map((entry) => entry.order.productionOrderId)}
              contextUnitLabelOf={(id) =>
                contextUnits.entries.find((unit) => unit.value === String(id))?.label ?? ''
              }
              rowIdentityOf={(row) => {
                const entry = ownerOf(row.key);
                return {
                  orderNo: entry ? displayErpOrderNo(entry.order) : '—',
                  itemCode: entry?.itemCode ?? '—',
                  itemName: entry?.itemName ?? '—',
                };
              }}
              hideTools
              addRequest={addRequest}
              onSelectedKeyChange={inspectSelectedPlan}
              rows={combined}
              pastConfirmedPlanIds={entries.flatMap((entry) => entry.pastConfirmedPlanIds)}
              planGroups={entries.map((entry) => ({
                id: entry.order.productionOrderNo,
                orderNo: displayErpOrderNo(entry.order),
                itemCode: entry.itemCode,
                itemName: entry.itemName,
                rowKeys: entry.editor.rows.map(
                  (row) => `${entry.order.productionOrderNo}::${row.key}`,
                ),
                addDisabled: getRemaining(entry) <= 0,
                onAdd: () => openPlanAdd(entry.order.productionOrderNo),
                summary: (
                  <dl className="erp-wo-plan-totals erp-wo-plan-group-totals">
                    {[
                      [m.orderQty, entry.order.orderQty],
                      [qtyNames.confirmedPlanQty, confirmedOf(entry)],
                      [qtyNames.draftPlanQty, draftOf(entry)],
                      [m.remainingQty, getRemaining(entry)],
                    ].map(([label, value]) => (
                      <div key={String(label)}>
                        <dt>{label}</dt>
                        <dd>
                          {formatQty(Number(value))} {entry.unit}
                        </dd>
                      </div>
                    ))}
                  </dl>
                ),
              }))}
              viewMode={planView === 'week' ? 'week' : 'grid'}
              layoutToolsTargetId={`${remainingId}-layout-tools`}
              orderQty={
                units.size === 1 ? entries.reduce((sum, entry) => sum + entry.order.orderQty, 0) : 0
              }
              hideTotals
              hideBoardTotal={units.size !== 1}
              uomLabel={units.size === 1 ? target.unit : ''}
              plantId={target.order.plantId}
              lines={[
                ...new Map(
                  entries.flatMap((entry) => entry.lines).map((line) => [line.id, line]),
                ).values(),
              ]}
              rowLinesOf={(row) => ownerOf(row.key)?.lines}
              rowUomLabelOf={(row) => ownerOf(row.key)?.unit ?? ''}
              rowDecimalScaleOf={(row) => ownerOf(row.key)?.decimalScale}
              rowLotOf={(row) => {
                const entry = ownerOf(row.key);
                return entry && { size: entry.lotSize, remaining: getRemaining(entry) };
              }}
              orderContextOf={(row) => {
                const entry = ownerOf(row.key);
                return entry ? (
                  <dl
                    className="erp-wo-selected-item-fields erp-wo-plan-owner"
                    aria-label={m.selectedPlanOrder}
                  >
                    <div>
                      <dt>ERP W/O</dt>
                      <dd>{displayErpOrderNo(entry.order)}</dd>
                    </div>
                    <div>
                      <dt>{c.itemCode}</dt>
                      <dd>{entry.itemCode}</dd>
                    </div>
                    <div>
                      <dt>{c.itemName}</dt>
                      <dd>{entry.itemName}</dd>
                    </div>
                    <ItemSpecEntry of={{ itemCode: entry.itemCode }} />
                    <div>
                      <dt>BOM</dt>
                      <dd>
                        {entry.bomOptions
                          .find((option) => option.value === row.draft.bomId)
                          ?.label.replace(/\bRev\.?\s*/g, m.revisionPrefix) ?? m.revisionMissing}
                      </dd>
                    </div>
                    <div>
                      <dt>Routing</dt>
                      <dd>
                        {entry.routingOptions
                          .find((option) => option.value === row.draft.routingId)
                          ?.label.replace(/\bRev\.?\s*/g, m.revisionPrefix) ?? m.revisionMissing}
                      </dd>
                    </div>
                  </dl>
                ) : null;
              }}
              orderNameOf={(row) => {
                const entry = ownerOf(row.key);
                return `${entry ? displayErpOrderNo(entry.order) : ''} / ${entry?.item ?? ''}`;
              }}
              statusNameOf={codeNames.productionPlanStatus}
              disabled={busy}
              failures={[]}
              addDisabled={entries.every((entry) => getRemaining(entry) <= 0)}
              onAdd={() => openPlanAdd()}
              onChange={(key, field, value) =>
                ownerOf(key)?.editor.change(originalKey(key), field, value)
              }
              rowPlantIdOf={(row) => ownerOf(row.key)?.order.plantId ?? null}
              onSplit={(row, qty) =>
                ownerOf(row.key)?.editor.splitMany(
                  originalKey(row.key),
                  qty,
                  ownerOf(row.key)?.decimalScale,
                )
              }
              onRemove={(row) => void remove(row)}
            />
          </div>
        )}
        {(stage === 'assign' || stage === 'release') && (
          <section className="erp-wo-multi-execution">
            <AdjustableLayout
              storageKey="omf-mes:work-planning:erp-wo-layout"
              collapsible
              count={entries.length}
              label={m.orderListAndDetail}
              ratio={0.25}
              className="erp-wo-master-selection-layout erp-wo-execution-selection-layout"
            >
              <ErpWorkOrderList
                entries={entries}
                selected={focus}
                disabled={busy}
                onSelect={(value) => {
                  if (value === focus) return;
                  const select = () => {
                    setExecutionDirty(false);
                    setFocus(value);
                    setMasterCleared(false);
                    setMasterFocus(value);
                  };
                  if (executionDirty) setPendingAction(() => select);
                  else select();
                }}
              />
              <div
                className="erp-wo-execution-selected"
                role="region"
                aria-label={m.selectedOrderDetail}
              >
                {target && <ErpWorkOrderInformation entry={target} />}
                {target && (
                  <ProcessWorkspace
                    key={`${focus}-${stage}`}
                    order={target.order}
                    initialStep={stage}
                    onDirtyChange={setExecutionDirty}
                    onStepChange={(value) => {
                      setStage(value);
                    }}
                  />
                )}
              </div>
            </AdjustableLayout>
          </section>
        )}
        {results.length > 0 && (
          <section className="pane" aria-label={m.resultsLabel}>
            <h2 className="section-title">{m.results}</h2>
            {hasConflict && (
              <Button
                variant="outlined"
                disabled={busy}
                onClick={() =>
                  setPendingAction(() => () => {
                    entries.forEach((entry) => entry.editor.discard());
                    setResults([]);
                    setHasConflict(false);
                  })
                }
              >
                {m.reload}
              </Button>
            )}
            <ul>
              {results.map((result, index) => (
                <li key={index}>{result}</li>
              ))}
            </ul>
            <p className="field-note">{m.resultsNote}</p>
          </section>
        )}
      </div>
      {(stage === 'master' || stage === 'plan') && (
        <ActionBar
          remainingId={remainingId}
          remaining={
            busy
              ? m.remaining.busy
              : !allReady
                ? m.remaining.notReady
                : plants.size !== 1
                  ? m.remaining.samePlant
                  : stage === 'master'
                    ? m.remaining.master
                    : distributionDirty
                      ? m.applyOrCancelDistribution
                      : slotGuidance !== null
                        ? slotGuidance
                        : !validTargets
                          ? m.remaining.requestedQty
                          : !fullyAllocated && editable
                            ? m.remaining.allocate
                            : dirty
                              ? m.remaining.unsaved
                              : !editable && !enough
                                ? planView === 'grid'
                                  ? ''
                                  : m.remaining.distribute
                                : !confirmInputComplete && editable
                                  ? m.checkInputs
                                  : enough && !editable
                                    ? m.remaining.assign
                                    : m.remaining.check
          }
          leading={
            <>
              {stage === 'plan' && dirty ? (
                <Button
                  variant="outlined"
                  disabled={busy || !dirty || !allReady || slotTakenRow !== undefined}
                  aria-describedby={slotTakenRow === undefined ? undefined : remainingId}
                  onClick={() => void save(false)}
                >
                  {messages.erpWorkOrderFlow.process.plan.saveDraft}
                </Button>
              ) : undefined}
            </>
          }
        >
          {stage === 'master' ? (
            <Button
              aria-describedby={remainingId}
              disabled={!allReady || plants.size !== 1}
              onClick={() => setStage('plan')}
            >
              {m.nextPlan}
            </Button>
          ) : (
            <>
              <Button variant="outlined" disabled={busy} onClick={() => moveStage('master')}>
                {m.previous}
              </Button>
              {editable ? (
                <Button
                  aria-describedby={remainingId}
                  disabled={
                    busy ||
                    !allReady ||
                    !fullyAllocated ||
                    !confirmInputComplete ||
                    distributionDirty ||
                    slotBlocked
                  }
                  onClick={() => void save(true)}
                >
                  {m.confirmAndAssign}
                </Button>
              ) : enough ? (
                <Button
                  aria-describedby={remainingId}
                  disabled={busy || dirty || distributionDirty}
                  onClick={() => setStage('assign')}
                >
                  {m.toAssign}
                </Button>
              ) : null}
            </>
          )}
        </ActionBar>
      )}
      {(stage === 'master' || stage === 'plan') && <LeaveGuard when={dirty || distributionDirty} />}
      {pendingAction && (
        <DiscardDialog
          onCancel={() => setPendingAction(null)}
          onConfirm={() => {
            pendingAction();
            setPendingAction(null);
          }}
        />
      )}
      {addOpen && (
        <PlanAddDialog
          initialOrder={addInitialOrder}
          targets={entries.map((entry) => ({
            id: entry.order.productionOrderNo,
            plantId: entry.order.plantId,
            label: `${displayErpOrderNo(entry.order)} / ${entry.item}`,
            remaining: getRemaining(entry),
            unit: entry.unit,
            decimalScale: entry.decimalScale,
            lotSize: entry.lotSize,
            defaults: entry.defaults,
            lines: entry.lines,
            ...(entry.processIds ? { processIds: entry.processIds } : {}),
          }))}
          existing={entries.flatMap((entry) =>
            entry.editor.rows.map((row) => ({
              planDate: row.draft.planDate,
              plannedLineId: row.draft.plannedLineId,
              plannedShiftId: row.draft.plannedShiftId,
              orderNo: displayErpOrderNo(entry.order),
              targetId: entry.order.productionOrderNo,
              label: row.planNo ?? `${row.draft.planDate} / ${row.draft.plannedQty}`,
            })),
          )}
          orderIds={entries.map((entry) => entry.order.productionOrderId)}
          onClose={() => setAddOpen(false)}
          onAdd={(number, draft) => {
            const entry = controllers[number];
            if (!entry || Number(draft.plannedQty) > getRemaining(entry)) return;
            entry.editor.add(draft);
            setFocus(number);
            setAddOpen(false);
          }}
        />
      )}
    </div>
  );
};
