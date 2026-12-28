import { getItem, getReleaseWorkOrder } from '@omf-mes/api-client';
import './release-selection.css';
import './release-check.css';
import {
  AlertBanner,
  Chip,
  EmptyState,
  SkeletonText,
  type Column,
  type SortState,
} from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { fetchAllPages } from '../../../patterns/fetch-all-pages';
import { InfoTip } from '../../../patterns/info-tip';
import { plantToday, toPlantDateTimeParts } from '../../../patterns/plant-time';
import { ListTable } from '../../../patterns/list-table';
import {
  currentPolicy,
  previousWorkingDay,
  toWorkingDays,
  WORKING_DAYS_POLICY_CODE,
} from '../../plant-working-days/working-days';

import { useApiClient } from '../../../patterns/api-context';
import { runRequest } from '../../../patterns/request';
import { CutHint } from '../../../patterns/cut-hint';
import { DetailHead, type DetailHeadCell } from '../../../patterns/detail-head';
import { itemSpecCell } from '../../../patterns/item-spec';
import {
  PaneListHead,
  PaneSplitter,
  usePaneSplit,
  type PaneCollapse,
} from '../../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../../patterns/split-orientation';
import { useRoutingOperations } from '../../routing/queries';
import { useWorkOrderMold } from '../../work-order/people-tool-queries';
import { useWorkOrderEquipment } from '../../work-order/resource-queries';
import { toWorkOrderFact, workOrderKeys, type WorkOrderFact } from '../../work-order/queries';
import { evaluateWorkOrderReleaseDraft } from '../../work-order-release/release-draft';
import type { ReleaseAttempt } from '../release-runner';
import { productionOrderItemKeys } from '../item-lookups';
import { isPastPlanningDate } from './planning-date-policy';
import { formatQty } from './process-model';
import { usePlanShifts } from './plan-shifts';
import type { OrderWorkOrder } from './queries';
import { CheckMark, CheckRow } from './release-check-row';
import {
  CHECK_KEYS,
  needsCheck,
  type CheckKey,
  type SectionCheck,
  type SummaryPart,
} from './release-checks';
import { LinkedDocsRow, type ReleasedRequests } from './release-docs';
import { releaseDateTime, useAssignmentValues, type ReleaseReviewPlan } from './release-review';
import { RevisionDetailButton } from './revision-detail';
import { WorkOrderCancelBlocked, WorkOrderCancelButton } from './work-order-cancel';
import { TerminalConnections, terminalCheckOf, useTerminalDirectory } from './terminal-connections';

const t = messages.erpWorkOrderFlow.process.release;

const pw = t.productionWarehouse;

const c = t.checks;

const hub = messages.common.inspectionHub;

export const MATERIAL_ISSUE_SHORTAGE_PATH = '/production/material-issue-requests?short=1';

export const RELEASE_BLOCK_LINKS: Record<string, string> = {
  PRODUCTION_WAREHOUSE_MISSING: '/master-data/warehouse-location',
  PRODUCTION_FLOOR_LOCATION_MISSING: '/production/work-order-assignments',
};

export interface ReleaseFailure {
  key: string;
  text: string;
  links: { label: string; to: string }[];
}

export const toReleaseFailures = (
  problems: readonly ReleaseAttempt[],
  failedText: (workOrderNo: string, reason: string) => string,
): ReleaseFailure[] =>
  problems.flatMap((attempt): ReleaseFailure[] => {
    const blocks = attempt.blocks ?? [];
    if (blocks.length === 0) {
      return [
        {
          key: `${String(attempt.workOrderId)}`,
          text: failedText(attempt.workOrderNo, attempt.reason ?? ''),
          links: [],
        },
      ];
    }
    return blocks.map((code) => ({
      key: `${String(attempt.workOrderId)}-${code}`,
      text: failedText(attempt.workOrderNo, pw.blocks[code] ?? code),
      links:
        RELEASE_BLOCK_LINKS[code] === undefined
          ? []
          : [{ label: pw.blockLinks[code] ?? code, to: RELEASE_BLOCK_LINKS[code] }],
    }));
  });

export const READINESS_KINDS = ['toReplenish', 'unavailable', 'semiFinishedPending'] as const;
export type ReadinessKind = (typeof READINESS_KINDS)[number];

export interface ReadinessRow {
  key: string;
  workOrderNo: string;
  kind: ReadinessKind;
  itemCode: string;
  itemName: string;
  qty: number;
  uomCode: string;
  readyByDate: string;
  readyByPassed: boolean;
}

export interface ReadinessNotice {
  counts: Record<ReadinessKind, number>;
  passedWorkOrders: number;
  releasedWorkOrderIds: number[];
  shortWorkOrderIds: number[];
  rows: ReadinessRow[];
}

export const readinessNotice = (attempts: readonly ReleaseAttempt[]): ReadinessNotice | null => {
  const rows: ReadinessRow[] = [];
  const releasedWorkOrderIds: number[] = [];
  const shortWorkOrderIds: number[] = [];
  let passedWorkOrders = 0;
  for (const attempt of attempts) {
    const readiness = attempt.readiness;
    if (readiness === undefined) continue;
    releasedWorkOrderIds.push(attempt.workOrderId);
    if (readiness.toReplenish.length + readiness.unavailable.length > 0) {
      shortWorkOrderIds.push(attempt.workOrderId);
      if (readiness.readyByPassed) passedWorkOrders += 1;
    }
    for (const kind of READINESS_KINDS) {
      const dated = kind !== 'semiFinishedPending';
      for (const item of readiness[kind]) {
        rows.push({
          key: `${String(attempt.workOrderId)}-${kind}-${String(item.itemId)}`,
          workOrderNo: attempt.workOrderNo,
          kind,
          itemCode: item.itemCode,
          itemName: item.itemName,
          qty: item.qty,
          uomCode: item.uomCode,
          readyByDate: dated ? readiness.readyByDate : '',
          readyByPassed: dated && readiness.readyByPassed,
        });
      }
    }
  }
  if (releasedWorkOrderIds.length === 0) return null;
  const kinds = (kind: ReadinessKind): number =>
    new Set(rows.filter((row) => row.kind === kind).map((row) => row.itemCode)).size;
  return {
    counts: {
      toReplenish: kinds('toReplenish'),
      unavailable: kinds('unavailable'),
      semiFinishedPending: kinds('semiFinishedPending'),
    },
    passedWorkOrders,
    releasedWorkOrderIds,
    shortWorkOrderIds,
    rows,
  };
};

export interface IssueDates {
  productionDate: string | null;
  issueWorkDate: string | null;
  undetermined: boolean;
}

export const useReleaseIssueDates = (
  workOrders: readonly OrderWorkOrder[],
  plantId: number | null,
): Map<number, IssueDates> | undefined => {
  const { client } = useApiClient();
  const details = useQueries({
    queries: workOrders.map((workOrder) => ({
      queryKey: workOrderKeys.batched(workOrder.workOrderId),
      retry: false,
      queryFn: async () =>
        toWorkOrderFact(
          await runRequest(() =>
            getReleaseWorkOrder(client, workOrder.workOrderId, { withValidation: false }),
          ),
        ),
    })),
  });
  const usesProductionWarehouses = details.some(
    (result) => result.data?.productionWarehouseMode === true,
  );
  const policies = useQuery({
    queryKey: ['work-orders', 'release-working-days', plantId ?? 0] as const,
    enabled: usesProductionWarehouses && plantId !== null,
    retry: false,
    queryFn: async ({ signal }) =>
      (
        await fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/app/operation-policies', {
              params: {
                query: { policyCode: WORKING_DAYS_POLICY_CODE, plantId: plantId ?? 0, page, size },
              },
              signal,
            }),
          ),
        )
      ).items,
  });
  if (!usesProductionWarehouses) return undefined;

  const today = plantToday();
  const policyKnown = policies.isSuccess;
  const days = toWorkingDays(currentPolicy(policies.data ?? [], plantId ?? 0, today)?.valueNumeric);
  const map = new Map<number, IssueDates>();
  workOrders.forEach((workOrder, index) => {
    const start = details[index]?.data?.plannedStartAt;
    const productionDate = start === undefined ? null : (toPlantDateTimeParts(start)?.date ?? null);
    if (productionDate === null) {
      map.set(workOrder.workOrderId, { productionDate, issueWorkDate: today, undetermined: false });
      return;
    }
    map.set(workOrder.workOrderId, {
      productionDate,
      issueWorkDate: policyKnown ? previousWorkingDay(productionDate, days).date : null,
      undetermined: !policyKnown,
    });
  });
  return map;
};

export interface ReleaseLine {
  workOrder: OrderWorkOrder;
  lotSizeText: string;
  lotSize: number | null;
  lotCount: number | null;
  error: string | null;
  touched: boolean;
}

export const useDefaultLotSizes = (workOrders: readonly OrderWorkOrder[]): Map<number, number> => {
  const { client } = useApiClient();
  const itemIds = [...new Set(workOrders.map((item) => item.itemId))];
  const results = useQueries({
    queries: itemIds.map((itemId) => ({
      queryKey: productionOrderItemKeys.detail(itemId),
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });
  const map = new Map<number, number>();
  workOrders.forEach((workOrder) => {
    const detail = results[itemIds.indexOf(workOrder.itemId)]?.data?.item;
    const size = detail?.defaultProductionLotSize ?? null;
    if (detail !== undefined && detail.baseUomId === workOrder.uomId && size !== null && size > 0) {
      map.set(workOrder.workOrderId, size);
    }
  });
  return map;
};

export const toReleaseLines = (
  workOrders: readonly OrderWorkOrder[],
  lotSizeTexts: Record<number, string>,
  defaults: Map<number, number>,
): ReleaseLine[] =>
  workOrders.map((workOrder) => {
    const text =
      lotSizeTexts[workOrder.workOrderId] ?? String(defaults.get(workOrder.workOrderId) ?? '');
    const evaluation = evaluateWorkOrderReleaseDraft(
      { lotSizeText: text, handoverNote: '' },
      workOrder.orderQty,
    );
    return {
      workOrder,
      lotSizeText: text,
      lotSize: evaluation.body?.lotSize ?? null,
      lotCount: evaluation.preview?.slotCount ?? null,
      error: evaluation.lotSizeError,
      touched: lotSizeTexts[workOrder.workOrderId] !== undefined,
    };
  });

export interface ReleaseStepProps {
  onSelectedWorkOrderChange?: (id: number | null) => void;
  onListOrderChange?: (workOrderIds: number[]) => void;
  selectedWorkOrderId?: number | null;
  workOrderCleared?: boolean;
  readOnly?: boolean;
  materialReview?: (workOrderId: number) => ReactNode;
  materialCheckOf?: (workOrderId: number) => SectionCheck;
  plantId?: number;
  reviewPlans?: ReleaseReviewPlan[];
  lines: ReleaseLine[] | undefined;
  orderNo?: string;
  itemCode?: string;
  itemName?: string;
  planDateOf?: (planId: number) => string | null;
  lineNameOf?: (lineId: number | null) => string;
  uomLabelOf: (uomId: number) => string;
  failures: ReleaseFailure[];
  issueDates?: Map<number, IssueDates>;
  revealErrors: boolean;
  onLotSizeChange: (workOrderId: number, value: string) => void;
  linkedDocs?: boolean;
  releasedRequestsOf?: (workOrderId: number) => ReleasedRequests;
  workOrderStatusName?: (statusCode: string) => string;
  onWorkOrderCancelled?: (workOrderNo: string) => Promise<void>;
}

const monthDay = (iso: string | null | undefined): string => (iso == null ? '' : iso.slice(5));

interface EffectCell {
  key: string;
  label: string;
  value: string;
  info?: string;
}

const effectCells = (
  lines: readonly ReleaseLine[],
  issueDates: Map<number, IssueDates> | undefined,
): EffectCell[] => {
  const totalLots = lines.reduce((sum, line) => sum + (line.lotCount ?? 0), 0);
  const fixed: EffectCell[] = [
    { key: 'status', label: t.effects.status, value: t.effects.statusValue(lines.length) },
    {
      key: 'lots',
      label: t.effects.lots,
      value: lines.some((line) => line.lotCount === null)
        ? t.effects.lotsPending
        : t.effects.lotsValue(totalLots),
    },
  ];
  const pqc: EffectCell = { key: 'pqc', label: t.effects.pqc, value: t.effects.pqcValue };
  if (issueDates === undefined) {
    return [
      ...fixed,
      { key: 'materials', label: t.effects.materials, value: t.effects.materialsValue },
      { key: 'picking', label: t.effects.picking, value: t.effects.pickingValue },
      pqc,
    ];
  }
  if (lines.some((line) => issueDates.get(line.workOrder.workOrderId)?.undetermined === true)) {
    return [
      ...fixed,
      {
        key: 'materials',
        label: t.effects.materials,
        value: pw.cells.materialsUndetermined,
        info: pw.materialsUndetermined,
      },
      { key: 'picking', label: pw.cells.picking, value: pw.cells.pickingAt, info: pw.pickingLine },
      pqc,
    ];
  }
  const dates = [
    ...new Set(
      lines
        .map((line) => issueDates.get(line.workOrder.workOrderId)?.issueWorkDate ?? null)
        .filter((date): date is string => date !== null),
    ),
  ].sort();
  const today = plantToday();
  const first = dates[0];
  if (first !== undefined && dates.every((date) => date <= today)) {
    return [
      ...fixed,
      {
        key: 'materials',
        label: t.effects.materials,
        value: pw.cells.materialsNow,
        info: pw.materialsNow(monthDay(dates.at(-1))),
      },
      { key: 'picking', label: pw.cells.picking, value: pw.cells.pickingNow, info: pw.pickingNow },
      pqc,
    ];
  }
  const upcoming = dates.filter((date) => date > today);
  const dateText = pw.dates(monthDay(upcoming[0] ?? first), Math.max(0, upcoming.length - 1));
  return [
    ...fixed,
    {
      key: 'materials',
      label: t.effects.materials,
      value: pw.cells.materialsAt(dateText),
      info: pw.materialsLine(dateText),
    },
    { key: 'picking', label: pw.cells.picking, value: pw.cells.pickingAt, info: pw.pickingLine },
    pqc,
  ];
};

const ReleaseEffects = ({ cells }: { cells: EffectCell[] }) => {
  const title = messages.screenPatterns.effectList.title(t.task);
  return (
    <section className="pane release-effects view-tools-row" role="region" aria-label={title}>
      <h3 className="section-title">{title}</h3>
      <dl>
        {cells.map((cell) => (
          <div key={cell.key}>
            <dt>
              {cell.label}
              {cell.info !== undefined && <InfoTip text={cell.info} />}
            </dt>
            <dd>{cell.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};

const scheduleText = (fact: WorkOrderFact | undefined): string | null => {
  const start = fact?.plannedStartAt ? toPlantDateTimeParts(fact.plannedStartAt) : null;
  const end = fact?.plannedEndAt ? toPlantDateTimeParts(fact.plannedEndAt) : null;
  if (!start || !end) return null;
  return c.schedule(
    `${monthDay(start.date)} ${start.time}`,
    end.date === start.date ? end.time : `${monthDay(end.date)} ${end.time}`,
  );
};

const WIDE_ASSIGN_CELLS = new Set<string>([t.view.equipment, t.view.mold, t.view.fgWarehouseCheck]);

interface RowProps {
  open: boolean;
  onToggle: () => void;
  check: SectionCheck | undefined;
}

const PlanCheckRow = ({
  open,
  onToggle,
  check,
  workOrder,
  plan,
  fact,
  issue,
  plantId,
  orderNo,
  itemCode,
  itemName,
  planDateOf,
  lineNameOf,
  uomLabelOf,
}: RowProps & {
  workOrder: OrderWorkOrder;
  plan: ReleaseReviewPlan | undefined;
  fact: WorkOrderFact | undefined;
  issue: IssueDates | undefined;
  plantId: number | null;
} & Pick<
    ReleaseStepProps,
    'orderNo' | 'itemCode' | 'itemName' | 'planDateOf' | 'lineNameOf' | 'uomLabelOf'
  >) => {
  const issueDate =
    issue === undefined
      ? null
      : issue.undetermined
        ? pw.decidedAtRelease
        : (issue.issueWorkDate ?? null);
  const planDate = plan?.planDate ?? planDateOf?.(workOrder.productionPlanId) ?? null;
  const summary: SummaryPart[] = [
    ...(plan === undefined ? [] : [plan.planNo]),
    ...[scheduleText(fact) ?? planDate].filter((part): part is string => part !== null),
    ...(issueDate === null
      ? []
      : [
          [
            pw.issueWorkDate,
            issue?.undetermined === true ? issueDate : monthDay(issueDate),
          ] as const,
        ]),
  ];
  const issueCells: DetailHeadCell[] =
    issue === undefined
      ? []
      : [
          { key: 'issueWorkDate', label: pw.issueWorkDate, value: issueDate ?? '—' },
          { key: 'productionDate', label: pw.productionDate, value: issue.productionDate ?? '—' },
        ];
  const cells: DetailHeadCell[] =
    plan === undefined
      ? [
          { key: 'orderNo', label: t.orderNo, value: orderNo ?? '—' },
          { key: 'itemCode', label: t.itemCode, value: itemCode ?? '—' },
          { key: 'itemName', label: t.itemName, value: itemName ?? '—' },
          itemSpecCell({ itemCode: itemCode }),
          { key: 'planDate', label: t.planDate, value: planDate ?? '—' },
          {
            key: 'line',
            label: t.line,
            value: lineNameOf?.(workOrder.productionLineId ?? null) ?? '—',
          },
          ...issueCells,
        ]
      : [
          { key: 'plan', label: t.plan, value: plan.planNo },
          { key: 'planDate', label: t.planDate, value: plan.planDate },
          {
            key: 'plannedQty',
            label: t.plannedQty,
            value: `${formatQty(plan.plannedQty)} ${uomLabelOf(plan.uomId)}`,
          },
          {
            key: 'line',
            label: t.line,
            value:
              lineNameOf?.(plan.plannedLineId) ??
              (plan.plannedLineId === null ? t.unassigned : `ID ${plan.plannedLineId}`),
          },
          {
            key: 'plannedStart',
            label: t.plannedStart,
            value: fact ? releaseDateTime(fact.plannedStartAt) : t.loadingValue,
          },
          {
            key: 'plannedEnd',
            label: t.plannedEnd,
            value: fact ? releaseDateTime(fact.plannedEndAt) : t.loadingValue,
          },
          {
            key: 'bom',
            label: 'BOM',
            size: 'row',
            value: (
              <span className="erp-wo-final-revision">
                {plan.bomLabel}
                <RevisionDetailButton
                  iconOnly
                  kind="BOM"
                  value={String(plan.bomId)}
                  content={plan.revisionContent?.bom}
                  availabilityContext={{
                    plantId,
                    quantity: plan.plannedQty,
                    released: plan.released,
                  }}
                />
              </span>
            ),
          },
          {
            key: 'routing',
            label: 'Routing',
            size: 'row',
            value: (
              <span className="erp-wo-final-revision">
                {plan.routingLabel}
                <RevisionDetailButton
                  iconOnly
                  kind="Routing"
                  content={plan.revisionContent?.routing}
                  value={String(plan.routingId)}
                  label={plan.routingLabel}
                />
              </span>
            ),
          },
          ...issueCells,
        ];
  return (
    <CheckRow title={c.plan} check={check} summary={summary} open={open} onToggle={onToggle}>
      <DetailHead label={t.planInfo} cells={cells} />
    </CheckRow>
  );
};

const AssignCheckRowLoaded = ({
  open,
  onToggle,
  check,
  fact,
  routingId,
  plantId,
  lineNameOf,
}: RowProps & {
  fact: WorkOrderFact;
  routingId: number | null;
  plantId: number | null;
  lineNameOf: ReleaseStepProps['lineNameOf'];
}) => {
  const operations = useRoutingOperations(routingId);
  const operation = operations.data?.items.find(
    (row) => row.routingOperationId === fact.routingOperationId,
  );
  const values = useAssignmentValues({
    fact,
    equipmentRequired: operation?.equipmentRequired === true,
    moldRequired: operation?.moldRequired === true,
    plantId,
    lineNameOf,
  });
  const summary: SummaryPart[] = values
    .filter(([name]) => name !== t.view.fgWarehouse)
    .map(([name, value], index) =>
      index === 0 ? (value ?? '') : ([name ?? '', value ?? ''] as const),
    );
  return (
    <CheckRow title={c.assign} check={check} summary={summary} open={open} onToggle={onToggle}>
      {operations.isError && (
        <AlertBanner variant="warning" title={t.view.operationSettingsFailed} />
      )}
      <DetailHead
        label={t.view.assignInfo}
        cells={values.map(([name, value]) => ({
          key: name ?? '',
          label: name,
          value,
          ...(WIDE_ASSIGN_CELLS.has(name ?? '') ? { size: 'wide' as const } : {}),
        }))}
      />
    </CheckRow>
  );
};

interface ListRow {
  line: ReleaseLine;
  checks: Partial<Record<CheckKey, SectionCheck>>;
  fact: WorkOrderFact | undefined;
  factFailed: boolean;
}

const OperationNameCell = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    <span className="release-check-operation" data-cut-text="">
      {text}
    </span>
  </CutHint>
);
const ResourceNameCell = ({ text }: { text: string }) => (
  <CutHint className="cut-hint-text" text={text}>
    <span className="release-check-resource" data-cut-text="">
      {text}
    </span>
  </CutHint>
);
const resourceText = (
  id: number | null | undefined,
  name: string | undefined,
  state: { isPending: boolean; isError: boolean },
) =>
  id == null
    ? '—'
    : (name ?? (state.isError ? `ID ${id}` : state.isPending ? t.loadingValue : `ID ${id}`));
const EquipmentNameCell = ({ id }: { id: number | null | undefined }) => {
  const equipment = useWorkOrderEquipment(id ?? null);
  return <ResourceNameCell text={resourceText(id, equipment.data?.equipmentName, equipment)} />;
};
const MoldNameCell = ({ id }: { id: number | null | undefined }) => {
  const mold = useWorkOrderMold(id ?? null);
  return <ResourceNameCell text={resourceText(id, mold.data?.moldName, mold)} />;
};

const SIDE_BY_SIDE_QUERY = '(min-width: 1440px)';

const byWorkDate = <T,>(
  items: readonly T[],
  sort: SortState | null,
  dateOf: (item: T) => string | null,
): T[] =>
  sort?.key !== 'workDate'
    ? [...items]
    : [...items].sort((left, right) => {
        const a = dateOf(left);
        const b = dateOf(right);
        if (a === b) return 0;
        if (a === null) return 1;
        if (b === null) return -1;
        return (a < b ? -1 : 1) * (sort.direction === 'descending' ? -1 : 1);
      });

export const ReleaseStep = ({
  onSelectedWorkOrderChange,
  onListOrderChange,
  selectedWorkOrderId,
  workOrderCleared,
  readOnly = false,
  materialReview,
  materialCheckOf,
  plantId,
  reviewPlans,
  lines,
  orderNo,
  itemCode,
  itemName,
  planDateOf,
  lineNameOf,
  uomLabelOf,
  failures,
  issueDates,
  linkedDocs = false,
  releasedRequestsOf,
  workOrderStatusName,
  onWorkOrderCancelled,
}: ReleaseStepProps) => {
  const { client } = useApiClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [localCleared, setLocalCleared] = useState(false);
  const [opened, setOpened] = useState<Partial<Record<CheckKey | 'docs', boolean>>>({});
  const [listSort, setListSort] = useState<SortState | null>({
    key: 'workDate',
    direction: 'ascending',
  });
  const workDateOf = (line: ReleaseLine): string | null =>
    reviewPlans?.find((plan) => plan.productionPlanId === line.workOrder.productionPlanId)
      ?.planDate ??
    planDateOf?.(line.workOrder.productionPlanId) ??
    null;
  const orderedLines = byWorkDate(lines ?? [], listSort, workDateOf);
  const orderKey = orderedLines.map((line) => line.workOrder.workOrderId).join(',');
  const notifyOrder = useRef(onListOrderChange);
  notifyOrder.current = onListOrderChange;
  useEffect(() => {
    notifyOrder.current?.(orderKey === '' ? [] : orderKey.split(',').map(Number));
  }, [orderKey]);
  const cleared = workOrderCleared ?? localCleared;
  const detailRef = useRef<HTMLElement>(null);
  const lastSelection = useRef<number | null>(null);
  const split = usePaneSplit('omf-mes:production-order:release-check:split');
  const layout = useSplitOrientation('omf-mes:production-order:release-check:split-orientation');
  const isStacked = layout.orientation === 'column';
  const withFacts = reviewPlans !== undefined;
  const facts = useQueries({
    queries: (lines ?? []).map((line) => ({
      queryKey: workOrderKeys.batched(line.workOrder.workOrderId),
      enabled: withFacts,
      retry: false,
      queryFn: async () =>
        toWorkOrderFact(
          await runRequest(() =>
            getReleaseWorkOrder(client, line.workOrder.workOrderId, { withValidation: false }),
          ),
        ),
    })),
  });
  const directory = useTerminalDirectory(plantId);
  const shifts = usePlanShifts();
  const selected = cleared
    ? undefined
    : (lines?.find(
        (line) =>
          String(line.workOrder.workOrderId) ===
          (selectedWorkOrderId == null ? selectedId : String(selectedWorkOrderId)),
      ) ?? orderedLines[0]);
  const activeWorkOrderId = selected?.workOrder.workOrderId ?? null;
  const pick = (workOrderId: number) => {
    if (workOrderId === activeWorkOrderId) {
      setLocalCleared(true);
      onSelectedWorkOrderChange?.(null);
      return;
    }
    setLocalCleared(false);
    setSelectedId(String(workOrderId));
    onSelectedWorkOrderChange?.(workOrderId);
  };
  useLayoutEffect(() => {
    if (activeWorkOrderId === null) return;
    const changed = lastSelection.current !== null && lastSelection.current !== activeWorkOrderId;
    lastSelection.current = activeWorkOrderId;
    const pane = detailRef.current;
    if (!changed || pane === null) return;
    pane.scrollTop = 0;
    const sideBySide = !isStacked && window.matchMedia?.(SIDE_BY_SIDE_QUERY).matches === true;
    if (!sideBySide) pane.scrollIntoView?.({ block: 'start', inline: 'nearest', behavior: 'auto' });
  }, [activeWorkOrderId, isStacked]);
  if (lines === undefined) return <SkeletonText lines={4} />;
  if (lines.length === 0) return <p className="empty-line">{t.empty}</p>;

  const today = plantToday();
  const planOf = (workOrder: OrderWorkOrder): ReleaseReviewPlan | undefined =>
    reviewPlans?.find((plan) => plan.productionPlanId === workOrder.productionPlanId);
  const checksOf = (line: ReleaseLine, index: number): ListRow['checks'] => {
    const workOrder = line.workOrder;
    const planDate =
      planOf(workOrder)?.planDate ?? planDateOf?.(workOrder.productionPlanId) ?? null;
    const fact = facts[index];
    return {
      plan:
        !readOnly && planDate !== null && isPastPlanningDate(planDate, today)
          ? { state: 'warn', summary: [], alerts: [c.planPast] }
          : { state: 'ok', summary: [] },
      assign: !withFacts
        ? undefined
        : fact?.data !== undefined
          ? fact.data.fgWarehouseDiffersFromErp === true
            ? { state: 'warn', summary: [], alerts: [c.erpWarehouseDiffers] }
            : { state: 'ok', summary: [] }
          : fact?.isError === true
            ? { state: 'warn', summary: [], alerts: [c.failed] }
            : { state: 'pending', summary: [c.pending] },
      material: materialCheckOf?.(workOrder.workOrderId),
      terminal: terminalCheckOf(directory, workOrder),
    };
  };
  const listed: ListRow[] = lines.map((line, index) => ({
    line,
    checks: checksOf(line, index),
    fact: facts[index]?.data,
    factFailed: facts[index]?.isError === true,
  }));
  const rows: ListRow[] = byWorkDate(listed, listSort, (row) => workDateOf(row.line));
  const attention = rows.filter((row) => needsCheck(Object.values(row.checks))).length;
  const shownChecks = CHECK_KEYS.filter((key) => rows.some((row) => row.checks[key] !== undefined));
  const hasBlocks = failures.some((failure) => failure.links.length > 0);
  const collapse: PaneCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hub.listCollapse,
    expandLabel: hub.listExpand,
    count: lines.length,
    detail: split.detail,
    layout: layout.control,
  };
  const resourceCell = (kind: 'equipment' | 'mold') => (row: ListRow) =>
    !withFacts ? (
      '—'
    ) : row.fact === undefined ? (
      row.factFailed ? (
        t.view.needsCheck
      ) : (
        t.loadingValue
      )
    ) : kind === 'equipment' ? (
      <EquipmentNameCell id={row.fact.plannedEquipmentId} />
    ) : (
      <MoldNameCell id={row.fact.plannedMoldId} />
    );
  const columns: Column<ListRow>[] = [
    {
      key: 'rowNo',
      header: 'No',
      width: '40px',
      align: 'end',
      render: (_row, rowIndex) => rowIndex + 1,
    },
    {
      key: 'workDate',
      header: t.view.columns.workDate,
      width: '88px',
      align: 'center',
      sortable: true,
      render: ({ line }) => {
        const date = workDateOf(line);
        return <span className="nowrap-cell">{date === null ? '—' : monthDay(date)}</span>;
      },
    },
    {
      key: 'process',
      header: t.view.columns.operation,
      render: ({ line }) => <OperationNameCell text={line.workOrder.operationName} />,
    },
    {
      key: 'shift',
      header: t.view.columns.shift,
      width: '64px',
      render: ({ line }) => (
        <span className="nowrap-cell">
          {line.workOrder.plannedShiftId == null
            ? '—'
            : shifts.shiftName(String(line.workOrder.plannedShiftId))}
        </span>
      ),
    },
    {
      key: 'equipment',
      header: t.view.columns.equipment,
      width: '80px',
      render: resourceCell('equipment'),
    },
    { key: 'mold', header: t.view.columns.mold, width: '80px', render: resourceCell('mold') },
    {
      key: 'quantity',
      header: t.view.columns.qty,
      width: '104px',
      align: 'end',
      render: ({ line }) => (
        <span className="nowrap-cell">
          {`${formatQty(line.workOrder.orderQty)} ${uomLabelOf(line.workOrder.uomId)}`}
        </span>
      ),
    },
    ...(workOrderStatusName === undefined
      ? []
      : [
          {
            key: 'progress',
            header: t.view.columns.progress,
            width: '64px',
            render: ({ line }: ListRow) => (
              <span className="nowrap-cell">{workOrderStatusName(line.workOrder.statusCode)}</span>
            ),
          } satisfies Column<ListRow>,
        ]),
    ...shownChecks.map((key): Column<ListRow> => ({
      key,
      header: c.columns[key],
      width: key === 'terminal' ? '68px' : '52px',
      align: 'center',
      render: (row) => <CheckMark check={row.checks[key]} title={c.columns[key]} />,
    })),
  ];

  const wo = selected?.workOrder;
  const selectedRow = rows.find((row) => row.line === selected);
  const selectedIndex = selected === undefined ? -1 : lines.indexOf(selected);
  const selectedFact = selectedIndex < 0 ? undefined : facts[selectedIndex]?.data;
  const isOpen = (key: CheckKey): boolean => {
    const check = selectedRow?.checks[key];
    return opened[key] ?? (key !== 'terminal' && check?.state !== 'none');
  };
  const rowProps = (key: CheckKey): RowProps => ({
    open: isOpen(key),
    onToggle: () => setOpened((current) => ({ ...current, [key]: !isOpen(key) })),
    check: selectedRow?.checks[key],
  });
  const materialNode = wo === undefined ? null : materialReview?.(wo.workOrderId);

  return (
    <div className="erp-wo-release-workspace release-check">
      {!readOnly && <ReleaseEffects cells={effectCells(lines, issueDates)} />}
      {!readOnly && failures.length > 0 && (
        <AlertBanner variant="error" title={hasBlocks ? pw.blockedTitle : undefined}>
          <ul className="erp-wo-release-failures">
            {failures.map((failure) => (
              <li key={failure.key}>
                {failure.text}
                {failure.links.map((link) => (
                  <Link
                    key={link.to}
                    className="action-link-button"
                    to={link.to}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {link.label}
                  </Link>
                ))}
              </li>
            ))}
          </ul>
        </AlertBanner>
      )}
      <div
        className={`po-board-split inspection-split list-detail-split release-check-split${isStacked ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <section className="pane list-detail-list release-check-list" aria-label={t.view.targets}>
          <PaneListHead title={t.view.targets} collapse={collapse}>
            {attention > 0 && (
              <Chip variant="status" status="warning" size="sm">
                {t.needsCheck(attention)}
              </Chip>
            )}
          </PaneListHead>
          <div className="erp-wo-release-selection-table">
            <ListTable
              label={t.view.targets}
              storageKey="omf-mes:production-order:columns:release-targets"
              scrollX={false}
              columns={columns}
              rows={rows}
              getRowId={(row) => String(row.line.workOrder.workOrderId)}
              sort={listSort}
              onSortChange={setListSort}
              pick={{
                currentId: wo === undefined ? null : String(wo.workOrderId),
                label: (row) => t.view.targetDetail(row.line.workOrder.workOrderNo),
                onPick: (row) => pick(row.line.workOrder.workOrderId),
              }}
            />
          </div>
        </section>
        <PaneSplitter
          label={hub.splitter}
          ratio={split.ratio}
          onChange={split.commit}
          onReset={split.reset}
          collapse={collapse}
        />
        {isStacked && (
          <PaneHeightSplitter
            label={hub.heightSplitter}
            height={layout.listHeight}
            onChange={layout.changeListHeight}
            onReset={layout.resetListHeight}
            collapse={collapse}
          />
        )}
        <section
          ref={detailRef}
          className="pane list-detail-detail release-check-detail"
          aria-label={t.view.selectedDetailLabel}
        >
          {selected === undefined || wo === undefined ? (
            <EmptyState size="sm" title={t.selectPrompt} />
          ) : (
            <>
              {onWorkOrderCancelled !== undefined && (
                <div className="release-check-detail-actions">
                  <WorkOrderCancelButton
                    key={wo.workOrderId}
                    workOrder={wo}
                    siblingCount={
                      lines.filter(
                        (line) =>
                          line.workOrder.productionPlanId === wo.productionPlanId &&
                          line.workOrder.workOrderId !== wo.workOrderId,
                      ).length
                    }
                    onDone={onWorkOrderCancelled}
                  />
                </div>
              )}
              {onWorkOrderCancelled !== undefined && <WorkOrderCancelBlocked workOrder={wo} />}
              <DetailHead
                label={t.view.selectedDetail}
                cells={[
                  { key: 'workOrderNo', label: t.view.cancel.workOrder, value: wo.workOrderNo },
                  {
                    key: 'operation',
                    label: t.view.columns.operation,
                    value: wo.operationName === '' ? '—' : wo.operationName,
                  },
                  {
                    key: 'qty',
                    label: t.view.columns.qty,
                    value: `${formatQty(wo.orderQty)} ${uomLabelOf(wo.uomId)}`,
                  },
                  ...(!readOnly && selected.lotCount !== null
                    ? [
                        {
                          key: 'lotCount',
                          label: t.columns.lotCount,
                          value: c.lotCount(selected.lotCount),
                        },
                      ]
                    : []),
                ]}
              />
              <PlanCheckRow
                {...rowProps('plan')}
                workOrder={wo}
                plan={planOf(wo)}
                fact={selectedFact}
                issue={issueDates?.get(wo.workOrderId)}
                plantId={plantId ?? null}
                orderNo={orderNo}
                itemCode={itemCode}
                itemName={itemName}
                planDateOf={planDateOf}
                lineNameOf={lineNameOf}
                uomLabelOf={uomLabelOf}
              />
              {withFacts &&
                (selectedFact === undefined ? (
                  <CheckRow title={c.assign} {...rowProps('assign')}>
                    {selectedRow?.checks.assign?.state === 'warn' ? (
                      <AlertBanner variant="error" title={t.view.assignmentFailed} />
                    ) : (
                      <SkeletonText lines={2} />
                    )}
                  </CheckRow>
                ) : (
                  <AssignCheckRowLoaded
                    key={wo.workOrderId}
                    {...rowProps('assign')}
                    fact={selectedFact}
                    routingId={planOf(wo)?.routingId ?? null}
                    plantId={plantId ?? null}
                    lineNameOf={lineNameOf}
                  />
                ))}
              {materialNode ? (
                <CheckRow title={c.material} {...rowProps('material')}>
                  {materialNode}
                </CheckRow>
              ) : null}
              {plantId != null && (
                <CheckRow title={c.terminal} {...rowProps('terminal')}>
                  <TerminalConnections
                    plain
                    key={wo.workOrderId}
                    plantId={plantId}
                    workOrder={wo}
                  />
                </CheckRow>
              )}
              {linkedDocs && (
                <LinkedDocsRow
                  workOrderId={wo.workOrderId}
                  workOrderNo={wo.workOrderNo}
                  released={releasedRequestsOf?.(wo.workOrderId)}
                  open={opened.docs}
                  onToggle={(next) => setOpened((current) => ({ ...current, docs: next }))}
                />
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
};
