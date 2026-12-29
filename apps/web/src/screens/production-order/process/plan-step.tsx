import {
  AlertBanner,
  Button,
  Chip,
  Icon,
  SearchInput,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import { DatePicker } from '../../../patterns/date-picker';
import { localName } from '../../../patterns/master-name';
import type { PlanSplitPart } from '../../production-plan/quantity-split';
import { useProductionLineReferenceQuery } from '../../production-plan/reference-queries';
import { AdjustableLayout } from './adjustable-layout';
import { AdjustableNativeTable } from './adjustable-table';
import { ListTable, type ListTablePick } from '../../../patterns/list-table';
import { plantToday } from '../../../patterns/plant-time';
import { Select } from '../../../patterns/select';
import {
  setupMinutesOf,
  type ProductionPlanDraftErrors,
  type ProductionPlanDraftField,
} from '../../production-plan/editor-model';
import { useApiClient } from '../../../patterns/api-context';
import { toApiError } from '../../../patterns/request';
import {
  savedCycleOf,
  type ProductionPlanEditorStateRow,
} from '../../production-plan/editor-state';
import { CycleTimeSummary } from './cycle-time-summary';
import { durationLabel } from './duration-label';
import { MissingNotice } from './master-details';
import { PlanCreationTools } from './plan-creation-tools';
import { planQuantities } from './plan-quantities';
import { PlanPostponeButton } from './plan-postpone-dialog';
import { PlanSplitDialog } from './plan-split-dialog';
import { PlanViewSwitch } from './plan-view-switch';
import { isPastPlanningDate, pastPlanningDateMessage } from './planning-date-policy';
import { usePlanningDays, planningDayKey, PlanningDayNotice } from './planning-working-days';
import { formatQty } from './process-model';
import { planWeek, shiftPlanDate } from './plan-view-model';
import { useDistributionCalendar } from './distribution-calendar-query';
import { DistributionControls } from './distribution-controls';
import { useObservedWidth } from './observed-width';
import { Segmented } from '../../../patterns/segmented';
import {
  compactQty,
  dotDate,
  monthLabel,
  planMonth,
  shiftPlanMonth,
  weekLabel,
  type BoardUnit,
} from './board-period';
import { MonthPlanBoard } from './month-plan-board';
import { CutHint } from '../../../patterns/cut-hint';
import type { ProductionOrderFact } from '../types';
import { apiErrorText, invalidateFlow } from '../release-runner';
import { PlanSlotEditor, type PlanSlot } from './plan-slot-editor';
import { lineSelectOptions } from './process-lines';
import { inLineOrder, sameSlot, useLinePlans, type LinePlan } from './line-day-plans';
import { movedOrder, reorderPlans, useLineSchedules } from './line-schedules';
import { canOfferPostpone, isVersionConflict } from './plan-postpone';
import { PartSplitDialog } from './part-split-dialog';
import { usePartRequirements } from './part-requirements';
import type { PartPick } from './plan-parts';
import { PlanSequence, type SequenceEntry } from './plan-sequence';
import { formatShortDate } from '../../../patterns/date-display';
import { ItemSpec, ItemSpecEntry } from '../../../patterns/item-spec';
import { firstShiftId, shiftHoursText, shiftOptionsKeeping, usePlanShifts } from './plan-shifts';
import { lotNotice } from './lot-multiple';
import {
  isRestDay,
  type CycleOperation,
  type ScheduledDraft,
  type StandardCycle,
} from './segmented-distribution-model';
import { PlanHint } from './plan-hint';
import { BoardOtherPlan, BoardPlan, WeekPlanBoard } from './week-plan-board';
import type { PlanRemoval } from './plan-remove';
import { breakSpansOf, setupStepsOf } from './plan-setup';
import { WeeklyPlanCard } from './weekly-plan-card';
import { useWeeklyPlanContext, type WeeklyContextPlan } from './weekly-plan-context';

const t = messages.erpWorkOrderFlow.process.plan;
const ui = t.workspace;
const p = messages.erpWoPlanning.step;
const c = messages.erpWoPlanning.common;
const s = messages.erpWoPlanning.sequence;

export type LineType = 'injection' | 'assembly';

export interface PlanLine {
  id: number;
  code: string;
  name: string;
  type?: LineType;
  /** 이번 달 이 품목의 W/O 가 있는 라인 */
  recommended?: boolean;
}
export interface PlanOrderGroup {
  id: string;
  orderNo: string;
  itemCode: string;
  itemName: string;
  rowKeys: readonly string[];
  summary: ReactNode;
  addDisabled: boolean;
  onAdd: () => void;
}
export interface PlanStepProps {
  cycleTimeFor?: (row: ProductionPlanEditorStateRow) => StandardCycle | null | undefined;
  pastConfirmedPlanIds?: readonly number[];
  planningTools?: ReactNode;
  currentOrderIds?: readonly number[];
  contextUnitLabelOf?: (uomId: number) => string;
  rowPlantIdOf?: (row: ProductionPlanEditorStateRow) => number | null;
  processIds?: readonly number[];
  rowProcessIdsOf?: (row: ProductionPlanEditorStateRow) => readonly number[] | undefined;
  rowIdentityOf?: (row: ProductionPlanEditorStateRow) => {
    orderNo: string;
    itemCode: string;
    itemName: string;
  };
  planGroups?: readonly PlanOrderGroup[];
  rows: ProductionPlanEditorStateRow[];
  orderQty: number;
  confirmedQty?: number | null;
  supply?: Pick<ProductionOrderFact, 'producedQty' | 'openWorkOrderQty' | 'writtenOffQty'>;
  uomLabel: string;
  plantId: number | null;
  lines: readonly PlanLine[];
  statusNameOf: (code: string) => string;
  disabled: boolean;
  unconfirmedLabel?: string;
  failures: string[];
  onAdd: () => void;
  addDisabled?: boolean;
  viewMode?: 'grid' | 'week';
  layoutToolsTargetId?: string;
  summaryTargetId?: string;
  hideEditorIdentity?: boolean;
  boardItem?: { code: string; name: string };
  hideTotals?: boolean;
  progressAction?: ReactNode;
  hideBoardTotal?: boolean;
  hideTools?: boolean;
  confirmedAction?: ReactNode;
  confirmedActionBeside?: boolean;
  onAddAt?: (slot: { planDate: string; lineId: string; shiftId: string; qty: string }) => void;
  addBlockedReason?: string;
  addRequest?: number;
  onSelectedKeyChange?: (key: string) => void;
  orderNameOf?: (row: ProductionPlanEditorStateRow) => string;
  orderContextOf?: (row: ProductionPlanEditorStateRow) => ReactNode;
  rowDecimalScaleOf?: (row: ProductionPlanEditorStateRow) => number | undefined;
  rowUomLabelOf?: (row: ProductionPlanEditorStateRow) => string;
  onAppend?: (drafts: ScheduledDraft[]) => void;
  distributionOrderLabel?: string;
  distributionIdentity?: { orderNo: string; itemCode: string; itemName: string };
  distributionStartDate?: string;
  distributionLines?: readonly PlanLine[];
  /** 그 계획의 W/O 에 맞춰 순서를 정한 라인 — 없으면 distributionLines */
  rowLinesOf?: (row: ProductionPlanEditorStateRow) => readonly PlanLine[] | undefined;
  distributionDecimalScale?: number;
  distributionLotSize?: number | null;
  rowLotOf?: (
    row: ProductionPlanEditorStateRow,
  ) => { size: number | null; remaining: number } | undefined;
  distributionCycle?: StandardCycle | null;
  distributionCycleOperations?: readonly CycleOperation[];
  distributionItemId?: number;
  distributionCycleTimeUnavailable?: boolean;
  onDistributionDirtyChange?: (dirty: boolean) => void;
  onSplit?: (row: ProductionPlanEditorStateRow, parts: PlanSplitPart[]) => void;
  onPostponed?: (count: number) => Promise<void>;
  postponeDisabled?: boolean;
  onChange: (key: string, field: ProductionPlanDraftField, value: string) => void;
  onRemove: (row: ProductionPlanEditorStateRow) => void;
}

const errorText = (errors: ProductionPlanDraftErrors, field: ProductionPlanDraftField) => {
  const error = errors[field];
  return error === undefined
    ? undefined
    : typeof error === 'object'
      ? error.message
      : t.errors[error];
};

const PlanFactsTable = ({
  label,
  rows,
}: {
  label: string;
  rows: readonly (readonly [string, ReactNode])[];
}) => (
  <table className="erp-wo-plan-facts-table" aria-label={label}>
    <tbody>
      {rows.map(([name, value]) => (
        <tr key={name}>
          <th scope="row">{name}</th>
          <td>{value || '—'}</td>
        </tr>
      ))}
    </tbody>
  </table>
);

const cellKeyOf = (group: string, date: string, shiftId: string): string =>
  `${group}|${date}|${shiftId}`;

const groupByCell = <T,>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> => {
  const byCell = new Map<string, T[]>();
  for (const item of items) {
    const key = keyOf(item);
    const list = byCell.get(key);
    if (list === undefined) byCell.set(key, [item]);
    else list.push(item);
  }
  return byCell;
};

const NO_CELL_ROWS: readonly ProductionPlanEditorStateRow[] = [];
const NO_CELL_CONTEXT: readonly WeeklyContextPlan[] = [];

type CellItem =
  | { kind: 'own'; row: ProductionPlanEditorStateRow }
  | { kind: 'context'; plan: WeeklyContextPlan }
  | { kind: 'other'; plan: LinePlan };

const itemOrder = (item: CellItem) =>
  item.kind === 'own'
    ? { planId: item.row.productionPlanId, sequenceNo: item.row.lineSequenceNo ?? null }
    : item.kind === 'context'
      ? { planId: item.plan.productionPlanId, sequenceNo: item.plan.lineSequenceNo ?? null }
      : item.plan;

const WEEK_LINE_COL = 136;
const WEEK_SHIFT_COL = 88;
const WEEK_DAY_COL = 92;
const WEEK_TOTAL_COL = 96;

export const PlanStep = ({
  cycleTimeFor,
  rows,
  pastConfirmedPlanIds = [],
  orderQty,
  confirmedQty,
  supply,
  uomLabel,
  plantId,
  lines,
  statusNameOf,
  unconfirmedLabel = ui.unconfirmed,
  disabled,
  failures,
  onAdd,
  addDisabled = false,
  onAppend,
  planningTools,
  currentOrderIds = [],
  contextUnitLabelOf,
  rowIdentityOf,
  rowPlantIdOf,
  processIds,
  rowProcessIdsOf,
  planGroups,
  distributionOrderLabel,
  distributionIdentity,
  distributionStartDate,
  distributionLines,
  rowLinesOf,
  distributionDecimalScale,
  distributionLotSize,
  rowLotOf,
  distributionCycle,
  distributionCycleOperations,
  distributionItemId,
  distributionCycleTimeUnavailable,
  onDistributionDirtyChange,
  onSplit,
  onPostponed,
  postponeDisabled = false,
  hideEditorIdentity = false,
  boardItem,
  hideTotals = false,
  progressAction,
  hideBoardTotal = hideTotals,
  hideTools = false,
  confirmedAction,
  confirmedActionBeside = false,
  onAddAt,
  addBlockedReason,
  addRequest = 0,
  onSelectedKeyChange,
  viewMode,
  layoutToolsTargetId,
  summaryTargetId,
  orderNameOf,
  orderContextOf,
  rowUomLabelOf,
  rowDecimalScaleOf,
  onChange,
  onRemove,
}: PlanStepProps) => {
  const [localView, setView] = useState('week');
  const [summaryTarget, setSummaryTarget] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    setSummaryTarget(
      summaryTargetId === undefined ? null : document.getElementById(summaryTargetId),
    );
  }, [summaryTargetId]);
  const board = useObservedWidth<HTMLElement>();
  const boardRef = board.element;

  useEffect(() => {
    const layout = boardRef.current?.closest<HTMLElement>('.erp-wo-plan-layout');
    const scrollport = layout?.closest<HTMLElement>('.process-page-body, .erp-wo-multi-body');
    if (!layout || !scrollport) return;
    let frame = 0;
    const measure = () => {
      const rect = scrollport.getBoundingClientRect();
      layout.style.setProperty('--plan-sticky-top', `${Math.max(12, 12 - rect.top)}px`);
      const above = layout.getBoundingClientRect().top + scrollport.scrollTop;
      layout.style.setProperty(
        '--plan-fit-height',
        `${Math.max(620, Math.min(rect.bottom, window.innerHeight) - Math.max(0, above) - 12)}px`,
      );
      layout.style.setProperty(
        '--plan-sticky-height',
        `${Math.max(120, Math.min(rect.bottom, window.innerHeight) - Math.max(0, rect.top) - 24)}px`,
      );
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule);
    observer?.observe(scrollport);
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule);
    measure();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
    };
  }, []);

  const [collapsedGroups, setCollapsedGroups] = useState<ReadonlySet<string>>(new Set());
  const view = viewMode ?? localView;
  const [showAll, setShowAll] = useState(false);
  const [contextSelection, setContextSelection] = useState<number | null>(null);
  const [splitOpen, setSplitOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const planDateCellRef = useRef<HTMLDivElement>(null);
  const [clearedWeekOf, setClearedWeekOf] = useState<string | null>(null);
  const [selectAdded, setSelectAdded] = useState(false);
  const beforeAdded = useRef<ReadonlySet<string> | null>(null);
  const previousAddRequest = useRef(addRequest);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [boardUnit, setBoardUnit] = useState<BoardUnit>('week');
  const editorId = useId();
  const layoutToolsId = layoutToolsTargetId ?? `${editorId}-layout-tools`;
  const lineSelectId = useId();
  const shiftSelectId = useId();
  const displayLines = useProductionLineReferenceQuery(plantId);
  const planShifts = usePlanShifts();
  function revealEditor() {
    const editor = document.getElementById(editorId);
    const board = editor?.closest('.erp-wo-plan-layout')?.querySelector('.erp-wo-plan-board');
    if (!editor || !board) return;
    const a = editor.getBoundingClientRect(),
      b = board.getBoundingClientRect();
    if (b.height > 0 && a.top >= b.bottom - 1 && Math.abs(a.left - b.left) < 2)
      editor.scrollIntoView({ block: 'start' });
  }

  const selected =
    clearedWeekOf !== null
      ? undefined
      : (rows.find((row) => row.key === selectedKey) ??
        rows.find((row) => !row.confirmed) ??
        rows[0]);
  const selectedRowKey = selected?.key;
  useEffect(() => {
    if (selectedRowKey) onSelectedKeyChange?.(selectedRowKey);
  }, [selectedRowKey, onSelectedKeyChange]);
  useEffect(() => {
    if (previousAddRequest.current === addRequest) return;
    previousAddRequest.current = addRequest;
    beforeAdded.current = new Set(rows.map((row) => row.key));
    setSelectAdded(true);
  }, [addRequest, rows]);
  useEffect(() => {
    if (!selectAdded || beforeAdded.current === null) return;
    const added = rows.find((row) => !beforeAdded.current?.has(row.key));
    if (!added) return;
    setContextSelection(null);
    setClearedWeekOf(null);
    setSelectedKey(added.key);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(revealEditor);
    setSelectAdded(false);
    beforeAdded.current = null;
  }, [rows, selectAdded]);

  const unitOf = (row: ProductionPlanEditorStateRow) => rowUomLabelOf?.(row) ?? uomLabel;
  const stateNameOf = (code: string) =>
    code === 'CONFIRMED' ? ui.confirmedState : statusNameOf(code);
  const nameOf = (row: ProductionPlanEditorStateRow) => row.planNo ?? t.newRow(row.displayNo);
  const lineName = (value: string, withCode = true) => {
    const line = lines.find((line) => String(line.id) === value);
    const known = displayLines.data?.items.find((line) => String(line.productionLineId) === value);
    return line
      ? withCode
        ? named(line.name, line.code)
        : line.name
      : known
        ? withCode
          ? named(localName(known.lineName, known.nameVi), known.lineCode)
          : localName(known.lineName, known.nameVi)
        : value
          ? p.lineId(value)
          : ui.unassigned;
  };
  const baseDate = anchor ?? (selected?.draft.planDate || clearedWeekOf || plantToday());
  const week = boardUnit === 'month' ? planMonth(baseDate) : planWeek(baseDate);
  const weekStart = week[0];
  const weekEnd = week.at(-1);

  const context = useWeeklyPlanContext(
    plantId,
    week[0]!,
    weekEnd!,
    showAll && view === 'week',
    currentOrderIds,
  );
  const contextRows =
    showAll && view === 'week'
      ? (context.data ?? []).filter(
          (plan) => !rows.some((row) => row.productionPlanId === plan.productionPlanId),
        )
      : [];
  const contextPlan = contextRows.find((plan) => plan.productionPlanId === contextSelection);
  const contextUnit = ({ uomId }: { uomId?: number }) =>
    uomId === undefined ? '' : contextUnitLabelOf?.(uomId) || p.unit(String(uomId));
  const addLines = onAddAt ? (distributionLines ?? lines) : [];
  const plannedGroups = new Set(rows.map((row) => row.draft.plannedLineId));
  const plannedShifts = new Set(
    rows.map((row) => `${row.draft.plannedLineId}|${row.draft.plannedShiftId}`),
  );
  const plannedClass = (group: string, shiftId?: string) =>
    (shiftId === undefined ? plannedGroups.has(group) : plannedShifts.has(`${group}|${shiftId}`))
      ? 'is-planned'
      : undefined;
  /** 달력 칸에서 바로 계획을 넣은 라인은 위로 옮기지 않고 보던 자리에 둔다(omf-all-around#529). */
  const [keptGroups, setKeptGroups] = useState<ReadonlySet<string>>(new Set());
  const recommendedGroups = new Set(
    addLines.filter((line) => line.recommended).map((line) => String(line.id)),
  );
  const rankOf = (group: string) =>
    plannedGroups.has(group) && !keptGroups.has(group) ? 0 : recommendedGroups.has(group) ? 1 : 2;
  const groups = [
    ...new Set([
      ...addLines.map((line) => String(line.id)),
      ...rows.map((row) => row.draft.plannedLineId),
      ...contextRows.map((row) => (row.plannedLineId === null ? '' : String(row.plannedLineId))),
    ]),
  ].sort((a, b) => rankOf(a) - rankOf(b));
  const [lineQuery, setLineQuery] = useState('');
  const lineNeedle = lineQuery.trim().toLowerCase();
  const [lineType, setLineType] = useState<LineType | 'all'>('all');
  const lineTypes = new Map(addLines.map((line) => [String(line.id), line.type]));
  const shownGroups = groups.filter(
    (group) =>
      (lineType === 'all' || lineTypes.get(group) === lineType) &&
      (lineNeedle === '' || lineName(group).toLowerCase().includes(lineNeedle)),
  );
  const sectionOf = (group: string): ReactNode => {
    const rank = rankOf(group);
    if (recommendedGroups.size === 0 || rank === 0) return undefined;
    if (shownGroups.find((entry) => rankOf(entry) === rank) !== group) return undefined;
    if (rank === 2) return group === shownGroups[0] ? undefined : ui.otherLines;
    return (
      <span className="erp-wo-line-recommended">
        <strong>{ui.recommendedTitle}</strong>
        <span>{ui.recommendedNote(shownGroups.filter((entry) => rankOf(entry) === 1).length)}</span>
      </span>
    );
  };
  const [slotPick, setSlotPick] = useState<{ slot: PlanSlot; anchor: HTMLElement } | null>(null);
  const boardPlants = plantId != null ? [plantId] : [];
  const boardOthers = useLinePlans(boardPlants, weekStart ?? '', weekEnd ?? '', currentOrderIds);
  const boardSchedules = useLineSchedules(boardPlants, weekStart ?? '', weekEnd ?? '');

  const shiftNameOrUnassigned = (id: string) =>
    id === '' ? messages.erpWoPlanning.shifts.unassigned : planShifts.shiftName(id);
  const shiftRowsOf = (group: string) => {
    const known = planShifts.shiftsOf(plantOfGroup(group), processIdsOfGroup(group)) ?? [];
    const knownIds = known.map((shift) => String(shift.id));
    const used = [
      ...rows
        .filter((row) => row.draft.plannedLineId === group)
        .map((row) => row.draft.plannedShiftId),
      ...contextRows
        .filter((plan) => (plan.plannedLineId === null ? '' : String(plan.plannedLineId)) === group)
        .map((plan) => (plan.plannedShiftId === null ? '' : String(plan.plannedShiftId))),
    ];
    const extra = [...new Set(used.filter((id) => !knownIds.includes(id)))];
    const shiftRows = [
      ...known.map((shift) => ({ id: String(shift.id), label: shift.name })),
      ...extra.map((id) => ({ id, label: shiftNameOrUnassigned(id) })),
    ];
    return shiftRows.length > 0 ? shiftRows : [{ id: '', label: shiftNameOrUnassigned('') }];
  };
  const weekScrollRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = weekScrollRef.current;
    const first = host?.querySelector('thead th');
    if (!host || !first) return;
    const update = () =>
      host.style.setProperty('--week-line-col', `${first.getBoundingClientRect().width}px`);
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(first);
    return () => observer.disconnect();
  }, [view, boardUnit]);

  const plantOf = (row: ProductionPlanEditorStateRow) => rowPlantIdOf?.(row) ?? plantId;
  const plantOfGroup = (group: string) => {
    const row = rows.find((row) => row.draft.plannedLineId === group);
    return row ? plantOf(row) : plantId;
  };
  const processIdsOf = (row: ProductionPlanEditorStateRow) => rowProcessIdsOf?.(row) ?? processIds;
  const processIdsOfGroup = (group: string) => {
    const groupRows = rows.filter((row) => row.draft.plannedLineId === group);
    return groupRows.length === 0
      ? processIds
      : [...new Set(groupRows.flatMap((row) => processIdsOf(row) ?? []))];
  };
  const calendarTargets = groups.flatMap((group) => {
    const id = plantOfGroup(group);
    return id && weekStart && weekEnd
      ? [
          {
            plantId: id,
            productionLineId: group ? Number(group) : null,
            from: weekStart,
            to: weekEnd,
          },
        ]
      : [];
  });
  if (selected && plantOf(selected) && selected.draft.planDate)
    calendarTargets.push({
      plantId: plantOf(selected)!,
      productionLineId: selected.draft.plannedLineId ? Number(selected.draft.plannedLineId) : null,
      from: selected.draft.planDate,
      to: selected.draft.planDate,
    });
  const workingDays = usePlanningDays(calendarTargets);
  const dayOfGroup = (group: string, date: string) => {
    const id = plantOfGroup(group);
    return id
      ? workingDays.data?.get(planningDayKey(id, group ? Number(group) : null, date))
      : undefined;
  };
  const rowsByCell = groupByCell(rows, (row) =>
    cellKeyOf(row.draft.plannedLineId, row.draft.planDate, row.draft.plannedShiftId),
  );
  const contextByCell = groupByCell(contextRows, (plan) =>
    cellKeyOf(
      plan.plannedLineId === null ? '' : String(plan.plannedLineId),
      plan.planDate,
      plan.plannedShiftId === null ? '' : String(plan.plannedShiftId),
    ),
  );
  const cellRowsOf = (group: string, date: string, shiftId: string) =>
    rowsByCell.get(cellKeyOf(group, date, shiftId)) ?? NO_CELL_ROWS;
  const cellContextOf = (group: string, date: string, shiftId: string) =>
    contextByCell.get(cellKeyOf(group, date, shiftId)) ?? NO_CELL_CONTEXT;
  const otherPlans = boardOthers.data ?? [];
  const cellItemsOf = (group: string, date: string, shiftId: string): CellItem[] => {
    const own = cellRowsOf(group, date, shiftId).map((row): CellItem => ({ kind: 'own', row }));
    const contextItems = cellContextOf(group, date, shiftId).map((plan): CellItem => ({
      kind: 'context',
      plan,
    }));
    const shown = new Set(contextRows.map((plan) => plan.productionPlanId));
    const others =
      group === '' || (own.length === 0 && isPastPlanningDate(date))
        ? []
        : otherPlans
            .filter(
              (plan) =>
                plan.lineId === group &&
                sameSlot(plan, { date, shiftId }) &&
                !(plan.planId !== null && shown.has(plan.planId)),
            )
            .map((plan): CellItem => ({ kind: 'other', plan }));
    return [...own, ...contextItems, ...others].sort((a, b) =>
      inLineOrder(itemOrder(a), itemOrder(b)),
    );
  };
  const restDayOf = (group: string, date: string) => {
    const day = dayOfGroup(group, date);
    return isRestDay(date, day === undefined ? undefined : { date, statusCode: day.statusCode });
  };

  const quantities = planQuantities(orderQty, confirmedQty, rows);
  const total = quantities.confirmed + quantities.draft;
  const draftQty = quantities.draft;
  const remaining = quantities.remaining;
  const offLotOf = (row: ProductionPlanEditorStateRow) => {
    if (row.confirmed) return null;
    const lot = rowLotOf?.(row) ?? { size: distributionLotSize ?? null, remaining };
    const qty = Number(row.draft.plannedQty);
    if (lot.size === null || (qty < lot.size && lot.remaining <= 0)) return null;
    return lotNotice(qty, lot.size, Number((Math.max(0, lot.remaining) + qty).toFixed(6)));
  };
  const choose = (row: ProductionPlanEditorStateRow) => {
    setContextSelection(null);
    setClearedWeekOf(null);
    setSelectedKey(row.key);
    onSelectedKeyChange?.(row.key);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(revealEditor);
  };
  const unpick = () => {
    setContextSelection(null);
    setClearedWeekOf(week[0] ?? plantToday());
  };
  const toggle = (row: ProductionPlanEditorStateRow) => {
    if (!contextPlan && row.key === selected?.key) unpick();
    else choose(row);
  };
  const pickContext = (plan: WeeklyContextPlan) => {
    if (contextPlan?.productionPlanId === plan.productionPlanId) {
      unpick();
      return;
    }
    setContextSelection(plan.productionPlanId);
    requestAnimationFrame(revealEditor);
  };
  const planPick: ListTablePick<ProductionPlanEditorStateRow> = {
    currentId: selected?.key ?? null,
    label: nameOf,
    onPick: toggle,
  };
  const columns: Column<ProductionPlanEditorStateRow>[] = [
    ...(orderNameOf && !planGroups
      ? [
          {
            key: 'order',
            header: p.orderItem,
            width: '192px',
            render: (row: ProductionPlanEditorStateRow) => (
              <CutHint className="cut-hint-text" text={orderNameOf(row)}>
                {orderNameOf(row)}
              </CutHint>
            ),
          },
        ]
      : []),
    {
      key: 'planDate',
      header: t.columns.planDate,
      align: 'center',
      width: '96px',
      render: (row) => formatShortDate(row.draft.planDate),
    },
    {
      key: 'line',
      header: t.columns.line,
      render: (row) => (
        <CutHint className="cut-hint-text" text={lineName(row.draft.plannedLineId, false)}>
          {lineName(row.draft.plannedLineId, false)}
        </CutHint>
      ),
    },
    {
      key: 'shift',
      header: t.columns.shift,
      width: '88px',
      render: (row) => (
        <span className="nowrap-cell">{planShifts.shiftName(row.draft.plannedShiftId)}</span>
      ),
    },
    {
      key: 'plannedQty',
      header: t.columns.plannedQty,
      width: '96px',
      align: 'end',
      render: (row) => `${formatQty(Number(row.draft.plannedQty) || 0)} ${unitOf(row)}`,
    },
    ...(cycleTimeFor
      ? [
          {
            key: 'cycleTime',
            header: p.expectedDuration,
            align: 'end' as const,
            width: '112px',
            render: (row: ProductionPlanEditorStateRow) => {
              const cycle = savedCycleOf(row) ?? cycleTimeFor(row);
              return cycle === undefined
                ? '—'
                : durationLabel(
                    cycle === null
                      ? null
                      : (cycle.seconds * Number(row.draft.plannedQty)) / cycle.qty,
                  );
            },
          },
          {
            key: 'standardCycleTime',
            header: p.standardCycle,
            align: 'end' as const,
            width: '88px',
            render: (row: ProductionPlanEditorStateRow) => {
              const cycle = savedCycleOf(row) ?? cycleTimeFor(row);
              return cycle === undefined
                ? '—'
                : cycle === null
                  ? p.unset
                  : p.seconds(formatQty(cycle.seconds));
            },
          },
          {
            key: 'cycleQty',
            header: p.cycleQty,
            align: 'end' as const,
            width: '96px',
            render: (row: ProductionPlanEditorStateRow) => {
              const cycle = savedCycleOf(row) ?? cycleTimeFor(row);
              return cycle == null ? '—' : `${formatQty(cycle.qty)} ${unitOf(row)}`;
            },
          },
        ]
      : []),
    {
      key: 'status',
      header: t.columns.status,
      width: '96px',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.confirmed ? 'success' : 'idle'}>
          {row.confirmed ? stateNameOf(row.statusCode) : unconfirmedLabel}
        </Chip>
      ),
    },
  ];

  const today = plantToday();
  const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const dayClass = (date: string): string | undefined => (date === today ? 'is-today' : undefined);
  const restHeaderOf = (date: string) =>
    groups.length ? groups.some((group) => restDayOf(group, date)) : weekdayOf(date) === 6;
  const dayTotalOf = (date: string) =>
    rows
      .filter((row) => row.draft.planDate === date && shownGroups.includes(row.draft.plannedLineId))
      .reduce((acc, row) => acc + (Number(row.draft.plannedQty) || 0), 0);
  const outsideWeek = rows.filter((row) => !week.includes(row.draft.planDate));
  const outsideGroups = [
    ...outsideWeek
      .reduce((map, row) => {
        const monday = row.draft.planDate ? (planWeek(row.draft.planDate)[0] ?? '') : '';
        map.set(monday, [...(map.get(monday) ?? []), row]);
        return map;
      }, new Map<string, ProductionPlanEditorStateRow[]>())
      .entries(),
  ]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
    .map(([monday, groupRows]) => {
      const units = [...new Set(groupRows.map(unitOf))];
      const sum = Number(
        groupRows.reduce((acc, row) => acc + (Number(row.draft.plannedQty) || 0), 0).toFixed(6),
      );
      const name = monday === '' ? p.noPlanDate : weekLabel(monday);
      return {
        key: monday || 'none',
        rows: groupRows,
        label: units.length === 1 ? `${name} (${formatQty(sum)} ${units[0]})` : name,
      };
    });
  const showPeriod = (date: string, unit: BoardUnit = boardUnit) => {
    setAnchor(date);
    setBoardUnit(unit);
    setContextSelection(null);
  };
  const shiftPeriod = (delta: number) =>
    showPeriod(
      boardUnit === 'month'
        ? shiftPlanMonth(weekStart ?? today, delta)
        : shiftPlanDate(weekStart ?? today, delta * 7),
    );
  const removalOf = (row: ProductionPlanEditorStateRow): PlanRemoval | undefined => {
    if (row.confirmed || disabled || row.isPending) return undefined;
    const name = `${nameOf(row)} ${formatQty(Number(row.draft.plannedQty) || 0)} ${unitOf(row)}`;
    return {
      label: t.remove(name),
      confirmLabel: t.removeConfirm(name),
      needsConfirm: row.productionPlanId !== null,
      onRemove: () => onRemove(row),
    };
  };
  const monthChip = (row: ProductionPlanEditorStateRow) => {
    const qty = Number(row.draft.plannedQty) || 0;
    return (
      <button
        key={row.key}
        type="button"
        className="erp-wo-month-chip"
        data-confirmed={row.confirmed}
        aria-pressed={!contextPlan && selected?.key === row.key}
        aria-controls={editorId}
        aria-label={`${ui.selectPlan(nameOf(row))}, ${formatQty(qty)} ${unitOf(row)}`}
        onClick={() => toggle(row)}
      >
        <PlanHint code={codeOfRow(row)} quantity={formatQty(qty)} unit={unitOf(row)}>
          {compactQty(qty)}
        </PlanHint>
      </button>
    );
  };
  const monthContextChip = (plan: WeeklyContextPlan) => (
    <button
      key={`context-${plan.productionPlanId}`}
      type="button"
      className="erp-wo-month-chip is-other"
      data-confirmed={!!plan.confirmedAt}
      aria-pressed={contextPlan?.productionPlanId === plan.productionPlanId}
      aria-controls={editorId}
      aria-label={p.contextDetail(plan.planNo, formatQty(plan.plannedQty), contextUnit(plan))}
      onClick={() => pickContext(plan)}
    >
      <PlanHint code={plan.itemCode} quantity={formatQty(plan.plannedQty)} unit={contextUnit(plan)}>
        {compactQty(plan.plannedQty)}
      </PlanHint>
    </button>
  );
  const shiftNameOf = (group: string, shiftId: string) =>
    shiftRowsOf(group).find((shiftRow) => shiftRow.id === shiftId)?.label ??
    planShifts.shiftName(shiftId);
  const slotAddButton = (
    group: string,
    date: string,
    shiftId: string,
    shiftName: string,
    labelled = false,
  ) => {
    if (
      onAddAt === undefined ||
      group === '' ||
      shiftId === '' ||
      isPastPlanningDate(date) ||
      restDayOf(group, date) ||
      disabled ||
      remaining <= 0
    )
      return null;
    const picked =
      slotPick?.slot.planDate === date &&
      slotPick.slot.lineId === group &&
      slotPick.slot.shiftId === shiftId;
    const name = lineName(group, false);
    return (
      <button
        type="button"
        className={`erp-wo-slot-add${labelled ? ' is-labelled' : ''}`}
        data-picked={picked || undefined}
        aria-expanded={picked}
        aria-label={p.slotAdd(dotDate(date), name, shiftName)}
        onClick={(event) =>
          setSlotPick(
            picked
              ? null
              : {
                  anchor: event.currentTarget,
                  slot: { planDate: date, lineId: group, lineName: name, shiftId, shiftName },
                },
          )
        }
      >
        <Icon name="add" size={16} aria-hidden />
        {labelled && c.add}
      </button>
    );
  };
  const isOver = (planId: number | null) => {
    const schedule = planId === null ? undefined : boardSchedules.data.plans.get(planId);
    return schedule?.exceedsShift === true && schedule.progressCode !== 'FINISHED';
  };
  const otherChip = (plan: LinePlan, sequence?: number, unit = '') => {
    const code = plan.itemCode ?? plan.by;
    return (
      <PlanHint
        key={`other-${plan.planId ?? `${plan.by}-${plan.quantity}`}`}
        className={`erp-wo-slot-taken${isOver(plan.planId) ? ' is-over' : ''}`}
        code={code}
        quantity={formatQty(plan.quantity)}
        unit={contextUnit(plan)}
      >
        {sequence !== undefined && <span className="erp-wo-week-seq">{sequence}</span>}
        <span className="erp-wo-week-card-tail">{code}</span>
        <b>{`${formatQty(plan.quantity)} ${unit}`.trim()}</b>
      </PlanHint>
    );
  };
  const codeOfRow = (row: ProductionPlanEditorStateRow) =>
    rowIdentityOf?.(row).itemCode ??
    boardItem?.code ??
    distributionIdentity?.itemCode ??
    nameOf(row);
  const slot = contextPlan
    ? {
        date: contextPlan.planDate,
        lineId: contextPlan.plannedLineId === null ? '' : String(contextPlan.plannedLineId),
        shiftId: contextPlan.plannedShiftId === null ? '' : String(contextPlan.plannedShiftId),
      }
    : selected
      ? {
          date: selected.draft.planDate,
          lineId: selected.draft.plannedLineId,
          shiftId: selected.draft.plannedShiftId,
        }
      : undefined;
  const slotReady =
    slot !== undefined && slot.date !== '' && slot.lineId !== '' && slot.shiftId !== '';
  const slotOnBoard = slotReady && week.includes(slot.date);
  const slotOthers = useLinePlans(
    boardPlants,
    slot?.date ?? '',
    slot?.date ?? '',
    currentOrderIds,
    slotReady && !slotOnBoard,
  );
  const slotSchedules = useLineSchedules(
    boardPlants,
    slot?.date ?? '',
    slot?.date ?? '',
    slotReady && !slotOnBoard,
  );
  const othersOfSlot = slotOnBoard ? boardOthers : slotOthers;
  const schedulesOfSlot = slotOnBoard ? boardSchedules : slotSchedules;
  const scheduledInSlot = slotReady
    ? (schedulesOfSlot.data.lines.get(slot.lineId) ?? []).filter(
        (plan) => plan.planDate === slot.date && String(plan.plannedShiftId) === slot.shiftId,
      )
    : [];
  const scheduleOf = (planId: number | null) =>
    scheduledInSlot.find((plan) => plan.productionPlanId === planId);
  const slotEntries = !slotReady
    ? []
    : [
        ...rows
          .filter(
            (row) =>
              row.draft.plannedLineId === slot.lineId &&
              row.draft.planDate === slot.date &&
              row.draft.plannedShiftId === slot.shiftId,
          )
          .map((row) => ({
            order: { planId: row.productionPlanId, sequenceNo: row.lineSequenceNo ?? null },
            entry: {
              key: row.key,
              planId: row.productionPlanId,
              code: codeOfRow(row),
              name: rowIdentityOf?.(row).itemName ?? boardItem?.name,
              quantity: Number(row.draft.plannedQty) || 0,
              unit: unitOf(row),
              selected: !contextPlan && selected?.key === row.key,
              schedule: scheduleOf(row.productionPlanId),
              isManualSetup: row.baseline?.setupMinutes != null,
            },
          })),
        ...(othersOfSlot.data ?? [])
          .filter((plan) => plan.lineId === slot.lineId && sameSlot(plan, slot))
          .map((plan) => ({
            order: plan,
            entry: {
              key: `other-${plan.planId ?? plan.by}`,
              planId: plan.planId,
              code: plan.itemCode ?? plan.by,
              name: plan.itemName,
              quantity: plan.quantity,
              unit: plan.uomId === undefined ? '' : (contextUnitLabelOf?.(plan.uomId) ?? ''),
              selected: contextPlan !== undefined && contextPlan.productionPlanId === plan.planId,
              schedule: scheduleOf(plan.planId),
              isManualSetup: plan.setupMinutes !== null,
            },
          })),
      ]
        .sort((a, b) => inLineOrder(a.order, b.order))
        .map(({ entry }) => entry);
  const autoSetupItems = [
    ...new Set(
      slotEntries.flatMap(({ schedule, isManualSetup }) =>
        schedule?.setupMinutes && !isManualSetup ? [schedule.itemId] : [],
      ),
    ),
  ];
  const slotChangeovers = useDistributionCalendar(
    slotReady && plantId !== null && autoSetupItems.length > 0
      ? [
          {
            key: 'slot',
            plantId,
            productionLineId: Number(slot.lineId),
            from: slot.date,
            to: slot.date,
            capacity: { cycleTimeSec: 1, decimalScale: 0 },
            itemIds: autoSetupItems,
          },
        ]
      : [],
  ).data?.get('slot')?.line?.changeovers;
  const sequenceEntries: SequenceEntry[] = slotEntries.map(({ isManualSetup, ...entry }) => ({
    ...entry,
    setup: setupStepsOf(
      entry.schedule?.setupMinutes,
      isManualSetup,
      entry.schedule && slotChangeovers?.get(entry.schedule.itemId),
    ),
  }));
  const plantShifts = planShifts.shiftsOf(plantId) ?? [];
  const slotShift = slotReady
    ? plantShifts.find((shift) => String(shift.id) === slot.shiftId)
    : undefined;
  const slotBreaks = slotReady
    ? breakSpansOf(slot.date, slotShift, plantShifts, (date) => restDayOf(slot.lineId, date))
    : [];
  const partRequirements = usePartRequirements(
    plantId,
    slot?.lineId ?? '',
    slot?.date ?? '',
    slotReady,
  );
  const partsError = partRequirements.isError ? toApiError(partRequirements.error) : null;
  const [partPick, setPartPick] = useState<PartPick | null>(null);
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState<{ where: string; text: string } | null>(null);
  const moveErrorKey = slotReady ? `${slot.date}|${slot.lineId}|${slot.shiftId}` : '';
  const movePlan = async (planId: number, step: -1 | 1) => {
    if (!slotReady || moving) return;
    setMoving(true);
    setMoveError(null);
    const ids = scheduledInSlot
      .map((plan) => ({ planId: plan.productionPlanId, sequenceNo: plan.lineSequenceNo ?? null }))
      .sort(inLineOrder)
      .map((plan) => plan.planId);
    try {
      await reorderPlans(client, slot, movedOrder(ids, planId, step));
    } catch (error) {
      const apiError = toApiError(error);
      setMoveError({
        where: moveErrorKey,
        text: isVersionConflict(apiError) ? s.conflict : apiErrorText(apiError),
      });
    } finally {
      await invalidateFlow(queryClient);
      setMoving(false);
    }
  };
  const selectedSchedule = selected ? scheduleOf(selected.productionPlanId) : undefined;
  const autoSetup =
    selected?.baseline?.setupMinutes == null ? (selectedSchedule?.setupMinutes ?? null) : null;
  const editDisabled = disabled || selected?.confirmed === true;
  const postponeButtonOf = (row: ProductionPlanEditorStateRow) =>
    onPostponed !== undefined && row.productionPlanId !== null && canOfferPostpone(row) ? (
      <PlanPostponeButton
        planId={row.productionPlanId}
        planNo={row.planNo ?? nameOf(row)}
        disabled={postponeDisabled || row.isPending}
        onDone={onPostponed}
      />
    ) : null;
  const selectedLineId = selected?.draft.plannedLineId ?? '';
  const selectableLines = (selected && rowLinesOf?.(selected)) ?? distributionLines ?? lines;
  const selectedLineOptions = [
    { value: '', label: ui.unassigned },
    ...(selectedLineId === '' || selectableLines.some((line) => String(line.id) === selectedLineId)
      ? []
      : [{ value: selectedLineId, label: lineName(selectedLineId, false) }]),
    ...lineSelectOptions(selectableLines),
  ];
  const editorTitle = contextPlan || selected?.confirmed ? p.planDetail : ui.editor;

  const pastDrafts = disabled
    ? []
    : rows.filter(
        (row) =>
          isPastPlanningDate(row.draft.planDate) &&
          (!row.confirmed ||
            (row.productionPlanId !== null && pastConfirmedPlanIds.includes(row.productionPlanId))),
      );
  const pastDraft = pastDrafts[0];
  const fixPastDate = (row: ProductionPlanEditorStateRow) => {
    setAnchor(null);
    choose(row);
    if (row.confirmed || typeof requestAnimationFrame !== 'function') return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        const trigger = planDateCellRef.current?.querySelector<HTMLButtonElement>('button');
        trigger?.focus();
        trigger?.click();
      }),
    );
  };
  const viewSwitch = !viewMode ? (
    <PlanViewSwitch value={view} onChange={setView} layoutToolsId={layoutToolsId} />
  ) : undefined;
  const viewInSummary = !hideTotals && !hideTools;
  const supplyTotals =
    quantities.confirmed > 0
      ? (
          [
            ['produced', ui.producedQty, supply?.producedQty],
            ['open', ui.openWorkOrderQty, supply?.openWorkOrderQty],
            ['written-off', ui.writtenOffQty, supply?.writtenOffQty || undefined],
          ] as const
        ).filter(([, , qty]) => qty !== undefined)
      : [];
  const weekShiftHours = shiftHoursText(planShifts.shiftsOf(plantId, processIds));
  const dayTotalUnit = !hideTotals
    ? uomLabel
    : !hideBoardTotal && rows[0]
      ? unitOf(rows[0])
      : undefined;
  const toolbar = (
    <div className={`erp-wo-plan-toolbar${viewInSummary ? ' is-merged' : ''}`}>
      {!hideTotals && (
        <div className="erp-wo-plan-progress-row">
          <dl className="erp-wo-plan-progress erp-wo-plan-summary" aria-label={p.planQty}>
            {(
              [
                ['order', ui.orderQty, orderQty],
                quantities.confirmed > 0 && draftQty > 0
                  ? (['planned', ui.plannedQty, total] as const)
                  : quantities.confirmed > 0
                    ? (['confirmed', ui.confirmedQty, quantities.confirmed] as const)
                    : (['draft', ui.draftQty, draftQty] as const),
                ...supplyTotals,
                quantities.excess > 0
                  ? (['excess', ui.excessQty, quantities.excess] as const)
                  : (['remaining', ui.remainingQty, remaining] as const),
              ] as const
            ).map(([kind, label, qty]) => (
              <div
                key={kind}
                data-kind={kind}
                data-attention={kind === 'remaining' && (qty ?? 0) > 0 ? 'true' : undefined}
                data-error={kind === 'excess' ? 'true' : undefined}
              >
                <dt>{label}</dt>
                <dd>
                  <strong>{qty == null ? '—' : formatQty(qty)}</strong>
                </dd>
              </div>
            ))}
          </dl>
          {uomLabel && <span>{uomLabel}</span>}
        </div>
      )}
      {!hideTools && (
        <PlanCreationTools
          context={
            hideTotals &&
            distributionCycle !== undefined && (
              <CycleTimeSummary cycle={distributionCycle} unit={uomLabel} />
            )
          }
          disabled={disabled}
          addDisabled={addDisabled || (!hideTotals && remaining <= 0)}
          hideAdd={onAddAt !== undefined && view === 'week'}
          onAdd={() => {
            beforeAdded.current = new Set(rows.map((row) => row.key));
            onAdd();
            setSelectAdded(true);
          }}
          {...(confirmedAction === undefined
            ? {}
            : confirmedActionBeside
              ? { leadingActions: confirmedAction }
              : { replaceActions: confirmedAction })}
        >
          {planningTools ??
            (onAppend && (
              <DistributionControls
                unitLabelOf={contextUnitLabelOf}
                orders={[
                  {
                    id: 'single',
                    ...distributionIdentity,
                    ...(plantId !== null ? { plantId } : {}),
                    label: distributionOrderLabel ?? p.currentOrder,
                    unit: uomLabel,
                    decimalScale: distributionDecimalScale,
                    lotSize: distributionLotSize,
                    bottleneckCycleTimeSec:
                      distributionCycle === undefined
                        ? undefined
                        : (distributionCycle?.seconds ?? null),
                    cycleQty: distributionCycle?.qty,
                    ...(distributionCycleOperations
                      ? { cycleOperations: distributionCycleOperations }
                      : {}),
                    ...(distributionItemId === undefined ? {} : { itemId: distributionItemId }),
                    ...(processIds === undefined ? {} : { processIds }),
                    cycleTimeUnavailable: distributionCycleTimeUnavailable,
                    pending: Math.max(0, remaining ?? orderQty - total),
                    lines: distributionLines ?? lines,
                    startDate: distributionStartDate,
                    lineId: rows.at(-1)?.draft.plannedLineId,
                  },
                ]}
                orderIds={currentOrderIds}
                existing={rows.map((row) => ({
                  ...row.draft,
                  owner: 'single',
                  productionPlanId: row.productionPlanId,
                  lineSequenceNo: row.lineSequenceNo ?? null,
                  setupMinutes: setupMinutesOf(row.draft),
                  ...(!row.confirmed &&
                  !row.isPending &&
                  !isPastPlanningDate(row.draft.planDate, today)
                    ? { draftKey: row.key }
                    : {}),
                }))}
                disabled={disabled}
                onDirtyChange={onDistributionDirtyChange}
                onApply={(drafts, replace) => {
                  for (const item of replace.remove) {
                    const row = rows.find((candidate) => candidate.key === item.key);
                    if (row) onRemove(row);
                  }
                  for (const item of replace.update) {
                    onChange(item.key, 'plannedQty', item.plannedQty);
                    if (item.planDateSourceCode)
                      onChange(item.key, 'planDateSourceCode', item.planDateSourceCode);
                  }
                  if (drafts.length) onAppend(drafts);
                }}
              />
            ))}
        </PlanCreationTools>
      )}
    </div>
  );
  const periodText = (
    <>
      <strong>
        {boardUnit === 'month' ? monthLabel(weekStart ?? today) : weekLabel(weekStart ?? today)}
      </strong>
      {weekStart && weekEnd && (
        <span className="erp-wo-week-dates">
          {dotDate(weekStart)} ~ {dotDate(weekEnd)}
        </span>
      )}
    </>
  );
  const showAllButton = (
    <button
      type="button"
      className="erp-wo-week-action"
      aria-pressed={showAll}
      disabled={plantId === null}
      onClick={() => {
        setShowAll((value) => !value);
        setContextSelection(null);
      }}
    >
      {p.showAll}
    </button>
  );
  const lineSearch = addLines.length > 0 && (
    <SearchInput
      size="sm"
      containerClassName="erp-wo-line-search"
      aria-label={ui.lineSearch}
      placeholder={ui.lineSearch}
      clearLabel={messages.common.clear}
      value={lineQuery}
      onChange={(event) => setLineQuery(event.target.value)}
      onClear={() => setLineQuery('')}
    />
  );
  const hasBothLineTypes = (['injection', 'assembly'] as const).every((type) =>
    addLines.some((line) => line.type === type),
  );
  const lineTypeFilter = hasBothLineTypes && (
    <div className="erp-wo-board-unit">
      <Segmented
        label={ui.lineTypes.label}
        options={[
          { value: 'all', label: ui.lineTypes.all },
          { value: 'injection', label: ui.lineTypes.injection },
          { value: 'assembly', label: ui.lineTypes.assembly },
        ]}
        value={lineType}
        onChange={setLineType}
      />
    </div>
  );
  const unitSwitch = (
    <div className="erp-wo-board-unit">
      <Segmented
        label={ui.boardUnits}
        options={[
          { value: 'week', label: ui.unitWeek },
          { value: 'month', label: ui.unitMonth },
        ]}
        value={boardUnit}
        onChange={(unit: BoardUnit) =>
          showPeriod(
            unit === 'month'
              ? shiftPlanDate(weekStart ?? today, 3)
              : week.includes(today)
                ? today
                : (weekStart ?? today),
            unit,
          )
        }
      />
    </div>
  );
  const todayButton = (
    <button type="button" className="erp-wo-week-action" onClick={() => showPeriod(today)}>
      {ui.today}
    </button>
  );
  const periodStep = (delta: -1 | 1) => {
    const name =
      boardUnit === 'month'
        ? delta < 0
          ? ui.previousMonth
          : ui.nextMonth
        : delta < 0
          ? ui.previousWeek
          : ui.nextWeek;
    return (
      <button
        type="button"
        className="erp-wo-week-action is-icon"
        aria-label={name}
        title={name}
        onClick={() => shiftPeriod(delta)}
      >
        <Icon name={delta < 0 ? 'chevron_left' : 'chevron_right'} size={18} />
      </button>
    );
  };
  const knownShifts = planShifts.shiftsOf(plantId, processIds) ?? [];
  const boardShifts =
    knownShifts.length > 0
      ? knownShifts.map((shift) => ({ id: String(shift.id), label: shift.name }))
      : [{ id: '', label: shiftNameOrUnassigned('') }];
  const offBoardPlans = groupByCell(
    [
      ...rows.map(({ draft }) => ({
        cell: `${draft.plannedLineId}|${draft.planDate}`,
        shiftId: draft.plannedShiftId,
      })),
      ...contextRows.map((plan) => ({
        cell: `${String(plan.plannedLineId ?? '')}|${plan.planDate}`,
        shiftId: String(plan.plannedShiftId ?? ''),
      })),
    ].filter(({ shiftId }) => !boardShifts.some((shift) => shift.id === shiftId)),
    ({ cell }) => cell,
  );
  const offBoardOf = (group: string, date: string) =>
    [...new Set(offBoardPlans.get(`${group}|${date}`)?.map(({ shiftId }) => shiftId))].map(
      (id) => ({ id, label: shiftNameOrUnassigned(id) }),
    );
  const dayHead = (date: string) => `${dotDate(date)} ${ui.weekdays[weekdayOf(date)] ?? ''}`;
  const boardPlans = (
    group: string,
    date: string,
    shift: { id: string; label: string },
    withShift = false,
  ) => {
    const shiftText = withShift ? shift.label : undefined;
    const items = cellItemsOf(group, date, shift.id);
    return items.map((item, index) => {
      const sequence = items.length > 1 ? index + 1 : undefined;
      if (item.kind === 'other') {
        const { plan } = item;
        const code = plan.itemCode ?? plan.by;
        return (
          <BoardOtherPlan
            key={`other-${plan.planId ?? `${plan.by}-${plan.quantity}`}`}
            code={code}
            quantity={formatQty(plan.quantity)}
            unit={contextUnit(plan)}
            sequence={sequence}
            shift={shiftText}
            over={isOver(plan.planId)}
          />
        );
      }
      if (item.kind === 'context') {
        const { plan } = item;
        return (
          <BoardPlan
            key={`context-${plan.productionPlanId}`}
            code={plan.itemCode}
            quantity={formatQty(plan.plannedQty)}
            unit={contextUnit(plan)}
            sequence={sequence}
            shift={shiftText}
            confirmed={!!plan.confirmedAt}
            over={isOver(plan.productionPlanId)}
            selected={contextPlan?.productionPlanId === plan.productionPlanId}
            label={p.planCheck(plan.planNo)}
            controls={editorId}
            onSelect={() => pickContext(plan)}
          />
        );
      }
      const { row } = item;
      return (
        <BoardPlan
          key={row.key}
          code={codeOfRow(row)}
          showCode={false}
          quantity={formatQty(Number(row.draft.plannedQty) || 0)}
          unit={unitOf(row)}
          sequence={sequence}
          shift={shiftText}
          confirmed={row.confirmed}
          over={isOver(row.productionPlanId)}
          selected={!contextPlan && selected?.key === row.key}
          label={ui.selectPlan(nameOf(row))}
          controls={editorId}
          onSelect={() => toggle(row)}
          removal={removalOf(row)}
        />
      );
    });
  };
  const lineTotalOf = (group: string) =>
    rows
      .filter((row) => row.draft.plannedLineId === group && week.includes(row.draft.planDate))
      .reduce((sum, row) => sum + (Number(row.draft.plannedQty) || 0), 0);
  return (
    <section className="erp-wo-plan-workspace" aria-label={t.heading}>
      {!hideTotals && progressAction && (
        <div className="erp-wo-plan-history-row">{progressAction}</div>
      )}
      {summaryTarget === null ? toolbar : createPortal(toolbar, summaryTarget)}
      {pastDraft && (
        <AlertBanner
          variant="warning"
          title={
            pastDraft.confirmed
              ? p.pastConfirmed
              : pastDrafts.length > 1
                ? p.pastMany(pastDrafts.length)
                : pastPlanningDateMessage()
          }
          action={
            <Button variant="outlined" onClick={() => fixPastDate(pastDraft)}>
              {pastDraft.confirmed ? p.checkPlan : p.fixPlanDate}
            </Button>
          }
        />
      )}
      {failures.length > 0 && (
        <AlertBanner variant="error" title={t.failedTitle}>
          <ul className="erp-wo-plain-list">
            {failures.map((failure) => (
              <li key={failure}>{failure}</li>
            ))}
          </ul>
        </AlertBanner>
      )}
      <AdjustableLayout
        storageKey="omf-mes:work-planning:plan-layout"
        label={p.layout}
        toolsTargetId={layoutToolsId}
        ratio={0.75}
        className="erp-wo-plan-layout"
      >
        <>
          <section
            className="pane erp-wo-plan-board"
            ref={board.ref}
            aria-label={view === 'week' ? ui.week : ui.grid}
          >
            {view !== 'week' ? (
              <div className="erp-wo-week-heading">
                <h2 className="section-title erp-wo-plan-board-title">{ui.gridHeading}</h2>
                {viewSwitch && <div className="erp-wo-week-actions">{viewSwitch}</div>}
              </div>
            ) : boardItem ? (
              <div className="erp-wo-week-heading is-compact">
                <h2 className="erp-wo-week-range">{periodText}</h2>
                <div className="erp-wo-week-actions is-period">
                  {periodStep(-1)}
                  {todayButton}
                  {periodStep(1)}
                  {unitSwitch}
                </div>
                <div className="erp-wo-week-actions">
                  {lineTypeFilter}
                  {lineSearch}
                  {showAllButton}
                  {viewSwitch}
                </div>
              </div>
            ) : (
              <div className="erp-wo-week-heading">
                <h2 className="section-title erp-wo-plan-board-title">{ui.weekHeading}</h2>
                <span className="erp-wo-week-range">{periodText}</span>
                <div className="erp-wo-week-actions">
                  {showAllButton}
                  {lineTypeFilter}
                  {lineSearch}
                  {unitSwitch}
                  {todayButton}
                  <div className="erp-wo-week-step">
                    {periodStep(-1)}
                    {periodStep(1)}
                  </div>
                  {viewSwitch}
                </div>
              </div>
            )}
            {view === 'week' && !boardItem && (showAll || weekShiftHours) && (
              <div className="erp-wo-week-subhead">
                {weekShiftHours && <span className="erp-wo-week-shifts">{weekShiftHours}</span>}
                {showAll && (
                  <div className="erp-wo-week-legend" aria-label={p.legend}>
                    <span>{p.currentPlans}</span>
                    <span className="is-other">{c.otherWo}</span>
                  </div>
                )}
              </div>
            )}
            {view === 'grid' ? (
              planGroups ? (
                <div className="erp-wo-grouped-plans">
                  {planGroups.map((group) => {
                    const groupRows = rows.filter((row) => group.rowKeys.includes(row.key));
                    const expanded = !collapsedGroups.has(group.id);
                    return (
                      <section
                        key={group.id}
                        className="erp-wo-plan-order-group"
                        aria-label={p.groupPlans(group.orderNo)}
                      >
                        <div className="erp-wo-plan-group-heading">
                          <Button
                            size="sm"
                            variant="text"
                            aria-expanded={expanded}
                            aria-label={p.groupToggle(group.orderNo, expanded)}
                            onClick={() =>
                              setCollapsedGroups((current) => {
                                const next = new Set(current);
                                if (next.has(group.id)) next.delete(group.id);
                                else next.add(group.id);
                                return next;
                              })
                            }
                          >
                            {expanded ? '▾' : '▸'} {group.orderNo}
                          </Button>
                          <span className="field-note">{p.groupCount(groupRows.length)}</span>
                          <Button
                            size="sm"
                            variant="outlined"
                            aria-label={p.groupAdd(group.orderNo)}
                            disabled={disabled || group.addDisabled}
                            onClick={group.onAdd}
                          >
                            {p.manualAdd}
                          </Button>
                        </div>
                        <dl className="erp-wo-selected-item-fields">
                          <div>
                            <dt>{c.itemCode}</dt>
                            <dd>{group.itemCode}</dd>
                          </div>
                          <div>
                            <dt>{c.itemName}</dt>
                            <dd>{group.itemName}</dd>
                          </div>
                          <ItemSpecEntry of={{ itemCode: group.itemCode }} />
                        </dl>
                        {group.summary}
                        {expanded && (
                          <ListTable
                            label={`${group.orderNo} ${ui.gridHeading}`}
                            storageKey="omf-mes:work-planning:group-plan-columns:v1"
                            className="erp-wo-plan-grid"
                            minWidth="42rem"
                            columns={columns}
                            rows={groupRows}
                            getRowId={(row) => row.key}
                            pick={planPick}
                            empty={<MissingNotice title={t.empty} />}
                          />
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <ListTable
                  label={ui.gridHeading}
                  storageKey="omf-mes:work-planning:plan-columns"
                  className="erp-wo-plan-grid"
                  minWidth="42rem"
                  columns={columns}
                  rows={rows}
                  getRowId={(row) => row.key}
                  pick={planPick}
                  empty={<MissingNotice title={t.empty} />}
                />
              )
            ) : (
              <>
                {showAll && context.isPending && (
                  <span role="status" className="visually-hidden">
                    {p.contextLoading}
                  </span>
                )}
                {showAll && context.isError && (
                  <AlertBanner
                    variant="error"
                    title={p.contextFailed}
                    action={
                      <Button size="sm" variant="outlined" onClick={() => void context.refetch()}>
                        {c.retry}
                      </Button>
                    }
                  >
                    {p.contextFailedNote}
                  </AlertBanner>
                )}
                {boardUnit === 'month' ? (
                  <MonthPlanBoard
                    dates={week}
                    today={today}
                    groups={shownGroups}
                    sectionOf={sectionOf}
                    lineName={(group) => lineName(group, false)}
                    plannedClassOf={plannedClass}
                    shiftRowsOf={shiftRowsOf}
                    restDayOf={restDayOf}
                    restHeaderOf={restHeaderOf}
                    emptyOf={(group, date, shiftId) =>
                      cellItemsOf(group, date, shiftId).length === 0
                    }
                    renderCell={(group, date, shiftId) => (
                      <>
                        {cellItemsOf(group, date, shiftId).map((item) =>
                          item.kind === 'own'
                            ? monthChip(item.row)
                            : item.kind === 'context'
                              ? monthContextChip(item.plan)
                              : otherChip(item.plan),
                        )}
                        {cellItemsOf(group, date, shiftId).length === 0 &&
                          slotAddButton(group, date, shiftId, shiftNameOf(group, shiftId))}
                      </>
                    )}
                    totals={
                      dayTotalUnit === undefined
                        ? undefined
                        : { dayOf: dayTotalOf, unit: dayTotalUnit }
                    }
                    lineLabel={t.columns.line}
                    shiftLabel={t.columns.shift}
                  />
                ) : boardItem ? (
                  <div className="erp-wo-week-scroll is-board">
                    <WeekPlanBoard
                      dates={week}
                      today={today}
                      groups={shownGroups}
                      shifts={boardShifts}
                      dateLabel={dayHead}
                      lineName={(group) => lineName(group, false)}
                      plannedClassOf={plannedClass}
                      sectionOf={sectionOf}
                      restDayOf={restDayOf}
                      restHeaderOf={restHeaderOf}
                      emptyOf={(group, date, shiftId) =>
                        cellItemsOf(group, date, shiftId).length === 0
                      }
                      renderCell={(group, date, shift) => (
                        <>
                          {boardPlans(group, date, shift)}
                          {slotAddButton(group, date, shift.id, shift.label)}
                        </>
                      )}
                      offBoardOf={offBoardOf}
                      renderOffBoard={(group, date, shift) => boardPlans(group, date, shift, true)}
                      totals={
                        dayTotalUnit === undefined
                          ? undefined
                          : { lineOf: lineTotalOf, dayOf: dayTotalOf, unit: dayTotalUnit }
                      }
                      lineLabel={t.columns.line}
                      totalLabel={ui.weekTotal}
                    />
                  </div>
                ) : (
                  <div ref={weekScrollRef} className="erp-wo-week-scroll">
                    <AdjustableNativeTable
                      storageKey="omf-mes:work-planning:week-columns:v8"
                      className="erp-wo-week-table"
                      widths={[
                        WEEK_LINE_COL,
                        WEEK_SHIFT_COL,
                        ...week.map(() => WEEK_DAY_COL),
                        ...(dayTotalUnit === undefined ? [] : [WEEK_TOTAL_COL]),
                      ]}
                      labels={[
                        t.columns.line,
                        t.columns.shift,
                        ...week.map((date) => (
                          <span
                            key={date}
                            className={
                              [dayClass(date), restHeaderOf(date) ? 'is-rest' : undefined]
                                .filter(Boolean)
                                .join(' ') || undefined
                            }
                          >
                            {dayHead(date)}
                          </span>
                        )),
                        ...(dayTotalUnit === undefined
                          ? []
                          : [
                              <span key="week-total" className="erp-wo-week-total-head">
                                {ui.weekTotal}
                              </span>,
                            ]),
                      ]}
                    >
                      {shownGroups.map((group) => {
                        const section = sectionOf(group);
                        const shiftRows = shiftRowsOf(group);
                        const mergedHolidays = new Set(
                          week.filter(
                            (date) =>
                              (restDayOf(group, date) || isPastPlanningDate(date, today)) &&
                              shiftRows.every(
                                (shiftRow) => cellItemsOf(group, date, shiftRow.id).length === 0,
                              ),
                          ),
                        );
                        return (
                          <tbody key={group} className="erp-wo-week-line">
                            {section !== undefined && (
                              <tr className="erp-wo-line-section">
                                <th
                                  scope="rowgroup"
                                  colSpan={week.length + (dayTotalUnit === undefined ? 2 : 3)}
                                >
                                  <span>{section}</span>
                                </th>
                              </tr>
                            )}
                            {shiftRows.map((shiftRow, index) => (
                              <tr key={shiftRow.id}>
                                {index === 0 && (
                                  <th
                                    scope="rowgroup"
                                    rowSpan={shiftRows.length}
                                    className={['erp-wo-week-line-name', plannedClass(group)]
                                      .filter(Boolean)
                                      .join(' ')}
                                  >
                                    <span title={lineName(group, false)}>
                                      {lineName(group, false)}
                                    </span>
                                  </th>
                                )}
                                <th
                                  scope="row"
                                  className={['erp-wo-week-shift', plannedClass(group, shiftRow.id)]
                                    .filter(Boolean)
                                    .join(' ')}
                                >
                                  <span>{shiftRow.label}</span>
                                </th>
                                {week.map((date) => {
                                  if (mergedHolidays.has(date))
                                    return index === 0 ? (
                                      <td
                                        key={date}
                                        rowSpan={shiftRows.length}
                                        className={[
                                          restDayOf(group, date)
                                            ? 'erp-wo-holiday-day'
                                            : 'erp-wo-past-day',
                                          dayClass(date) ?? '',
                                        ]
                                          .join(' ')
                                          .trim()}
                                      >
                                        {restDayOf(group, date) && (
                                          <span className="erp-wo-holiday-day-label">
                                            {c.holiday}
                                          </span>
                                        )}
                                      </td>
                                    ) : null;
                                  const items = cellItemsOf(group, date, shiftRow.id);
                                  const rest = restDayOf(group, date);
                                  const pastEmpty =
                                    !rest && isPastPlanningDate(date, today) && items.length === 0;
                                  return (
                                    <td
                                      key={date}
                                      className={
                                        [
                                          rest ? 'erp-wo-holiday-day' : '',
                                          pastEmpty ? 'erp-wo-past-day' : '',
                                          items.length > 0 ? 'has-plans' : '',
                                          dayClass(date) ?? '',
                                        ]
                                          .filter(Boolean)
                                          .join(' ') || undefined
                                      }
                                    >
                                      {rest && items.length === 0 && (
                                        <span className="erp-wo-holiday-day-label">
                                          {c.holiday}
                                        </span>
                                      )}
                                      {items.map((item, order) =>
                                        item.kind === 'own' ? (
                                          <WeeklyPlanCard
                                            key={item.row.key}
                                            sequence={items.length > 1 ? order + 1 : undefined}
                                            over={isOver(item.row.productionPlanId)}
                                            planNo={nameOf(item.row)}
                                            orderNo={
                                              rowIdentityOf?.(item.row).orderNo ??
                                              orderNameOf?.(item.row)
                                            }
                                            itemCode={rowIdentityOf?.(item.row).itemCode}
                                            itemName={rowIdentityOf?.(item.row).itemName}
                                            quantity={formatQty(
                                              Number(item.row.draft.plannedQty) || 0,
                                            )}
                                            unit={unitOf(item.row)}
                                            confirmed={item.row.confirmed}
                                            selected={
                                              !contextPlan && selected?.key === item.row.key
                                            }
                                            label={ui.selectPlan(nameOf(item.row))}
                                            controls={editorId}
                                            onSelect={() => toggle(item.row)}
                                            removal={removalOf(item.row)}
                                          />
                                        ) : item.kind === 'context' ? (
                                          <WeeklyPlanCard
                                            key={`context-${item.plan.productionPlanId}`}
                                            sequence={items.length > 1 ? order + 1 : undefined}
                                            over={isOver(item.plan.productionPlanId)}
                                            planNo={item.plan.planNo}
                                            orderNo={item.plan.orderNo}
                                            itemCode={item.plan.itemCode}
                                            itemName={item.plan.itemName}
                                            quantity={formatQty(item.plan.plannedQty)}
                                            unit={contextUnit(item.plan)}
                                            confirmed={!!item.plan.confirmedAt}
                                            other
                                            selected={
                                              contextPlan?.productionPlanId ===
                                              item.plan.productionPlanId
                                            }
                                            label={p.planCheck(item.plan.planNo)}
                                            controls={editorId}
                                            onSelect={() => pickContext(item.plan)}
                                          />
                                        ) : (
                                          otherChip(
                                            item.plan,
                                            items.length > 1 ? order + 1 : undefined,
                                            contextUnit(item.plan),
                                          )
                                        ),
                                      )}
                                      {slotAddButton(
                                        group,
                                        date,
                                        shiftRow.id,
                                        shiftRow.label,
                                        items.length > 0,
                                      )}
                                    </td>
                                  );
                                })}
                                {dayTotalUnit !== undefined &&
                                  (() => {
                                    const sum = Number(
                                      week
                                        .flatMap((date) => cellRowsOf(group, date, shiftRow.id))
                                        .reduce(
                                          (acc, row) => acc + (Number(row.draft.plannedQty) || 0),
                                          0,
                                        )
                                        .toFixed(6),
                                    );
                                    return (
                                      <td
                                        className="erp-wo-week-row-total"
                                        data-empty={sum === 0 || undefined}
                                      >
                                        <span className="erp-wo-week-total">
                                          {sum === 0 ? '—' : formatQty(sum)}
                                        </span>
                                      </td>
                                    );
                                  })()}
                              </tr>
                            ))}
                          </tbody>
                        );
                      })}
                      {dayTotalUnit !== undefined && groups.length > 0 && (
                        <tfoot>
                          <tr>
                            <th scope="row" colSpan={2}>
                              {c.dayTotal}
                            </th>
                            {week.map((date) => {
                              const sum = dayTotalOf(date);
                              return (
                                <td
                                  key={date}
                                  className={dayClass(date)}
                                  data-empty={sum === 0 || undefined}
                                >
                                  <span className="erp-wo-week-total">
                                    {sum === 0
                                      ? '—'
                                      : `${formatQty(Number(sum.toFixed(6)))} ${dayTotalUnit}`}
                                  </span>
                                </td>
                              );
                            })}
                            {(() => {
                              const sum = Number(
                                week.reduce((acc, date) => acc + dayTotalOf(date), 0).toFixed(6),
                              );
                              return (
                                <td
                                  className="erp-wo-week-row-total"
                                  data-empty={sum === 0 || undefined}
                                >
                                  <span className="erp-wo-week-total">
                                    {sum === 0 ? '—' : `${formatQty(sum)} ${dayTotalUnit}`}
                                  </span>
                                </td>
                              );
                            })()}
                          </tr>
                        </tfoot>
                      )}
                    </AdjustableNativeTable>
                  </div>
                )}
                {groups.length > 0 && shownGroups.length === 0 && (
                  <MissingNotice title={ui.lineSearchEmpty} />
                )}
                {rows.length === 0 &&
                  contextRows.length === 0 &&
                  groups.length === 0 &&
                  !context.isFetching && <MissingNotice title={t.empty} />}
                {outsideWeek.length > 0 && (
                  <div className="erp-wo-plan-outside">
                    <span>{boardUnit === 'month' ? ui.outsideMonth : ui.outsideWeek}</span>
                    {outsideGroups.map((group) => (
                      <Button
                        key={group.key}
                        size="sm"
                        variant="text"
                        onClick={() => {
                          const first = group.rows[0];
                          if (!first) return;
                          choose(first);
                          setAnchor(first.draft.planDate || null);
                        }}
                      >
                        {group.label}
                      </Button>
                    ))}
                  </div>
                )}
              </>
            )}
            {hideTotals && !hideBoardTotal && (
              <p className="erp-wo-plan-total">
                {t.total(formatQty(total), formatQty(orderQty), uomLabel)}
              </p>
            )}
          </section>
          {slotReady && (
            <PlanSequence
              where={[
                `${lineName(slot.lineId, false)},`,
                dotDate(slot.date),
                ui.weekdays[weekdayOf(slot.date)],
                slotShift === undefined
                  ? planShifts.shiftName(slot.shiftId)
                  : shiftHoursText([slotShift]),
              ].join(' ')}
              date={slot.date}
              shift={slotShift}
              breaks={slotBreaks}
              entries={sequenceEntries}
              failed={schedulesOfSlot.isError || othersOfSlot.isError}
              moving={moving || postponeDisabled}
              unsaved={rows.some((row) => row.isDirty)}
              error={moveError?.where === moveErrorKey ? moveError.text : null}
              parts={{
                plans: partRequirements.data?.items ?? [],
                calculatedAt: partRequirements.data?.calculatedAt ?? null,
                failed:
                  partsError !== null && !(partsError.kind === 'http' && partsError.status === 404),
                onRetry: () => void partRequirements.refetch(),
                splitBlocked: postponeDisabled || moving,
                unsaved: rows.some((row) => row.isDirty),
                onSplit: setPartPick,
              }}
              onMove={(planId, step) => void movePlan(planId, step)}
              onRetry={() => {
                schedulesOfSlot.refetch();
                void othersOfSlot.refetch();
              }}
            />
          )}
          {partPick !== null && (
            <PartSplitDialog
              pick={partPick}
              lineNameOf={(lineId) => lineName(String(lineId), false)}
              onClose={() => setPartPick(null)}
            />
          )}
        </>
        <section
          className={`pane erp-wo-plan-editor${contextPlan || selected?.confirmed ? ' is-detail' : ''}`}
          id={editorId}
          aria-label={editorTitle}
        >
          <div className="erp-wo-plan-editor-heading">
            <h2 className="section-title">{editorTitle}</h2>
            {contextPlan ? (
              <span className="erp-wo-plan-editor-badges">
                <span className="field-note">{c.otherWo}</span>
                <Chip
                  size="sm"
                  variant="status"
                  status={contextPlan.confirmedAt ? 'success' : 'idle'}
                >
                  {contextPlan.confirmedAt ? stateNameOf(contextPlan.statusCode) : ui.unconfirmed}
                </Chip>
              </span>
            ) : (
              selected !== undefined && (
                <Chip size="sm" variant="status" status={selected.confirmed ? 'success' : 'idle'}>
                  {selected.confirmed ? stateNameOf(selected.statusCode) : unconfirmedLabel}
                </Chip>
              )
            )}
          </div>
          {contextPlan ? (
            <>
              <PlanFactsTable
                label={p.detail(contextPlan.planNo)}
                rows={[
                  [t.columns.planNo, contextPlan.planNo],
                  [c.erpWo, contextPlan.orderNo],
                  [c.itemCode, contextPlan.itemCode],
                  [c.itemName, contextPlan.itemName],
                  [messages.common.itemSpec, <ItemSpec of={{ itemCode: contextPlan.itemCode }} />],
                  [t.columns.planDate, formatShortDate(contextPlan.planDate)],
                  [
                    t.columns.line,
                    lineName(
                      contextPlan.plannedLineId === null ? '' : String(contextPlan.plannedLineId),
                      false,
                    ),
                  ],
                  [
                    t.columns.shift,
                    planShifts.shiftName(
                      contextPlan.plannedShiftId === null ? '' : String(contextPlan.plannedShiftId),
                    ),
                  ],
                  [
                    t.columns.plannedQty,
                    `${formatQty(contextPlan.plannedQty)} ${contextUnit(contextPlan)}`,
                  ],
                ]}
              />
            </>
          ) : selected === undefined ? (
            <p className="erp-wo-pick-prompt">{ui.selectPrompt}</p>
          ) : (
            <>
              {hideEditorIdentity ? null : orderContextOf ? (
                orderContextOf(selected)
              ) : rowIdentityOf ? (
                <dl className="erp-wo-context-plan-facts">
                  {(
                    [
                      [c.erpWo, rowIdentityOf(selected).orderNo],
                      [c.itemCode, rowIdentityOf(selected).itemCode],
                      [c.itemName, rowIdentityOf(selected).itemName],
                      [
                        messages.common.itemSpec,
                        <ItemSpec of={{ itemCode: rowIdentityOf(selected).itemCode }} />,
                      ],
                    ] as [string, ReactNode][]
                  ).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                orderNameOf && (
                  <p className="field-note erp-wo-plan-order">{orderNameOf(selected)}</p>
                )
              )}
              {selected.confirmed ? (
                <PlanFactsTable
                  label={p.detail(selected.planNo ?? nameOf(selected))}
                  rows={[
                    ...(selected.planNo
                      ? ([[t.columns.planNo, selected.planNo]] as [string, string][])
                      : []),
                    [t.columns.planDate, formatShortDate(selected.draft.planDate)],
                    [t.columns.line, lineName(selected.draft.plannedLineId, false)],
                    [t.columns.shift, planShifts.shiftName(selected.draft.plannedShiftId)],
                    [
                      t.columns.plannedQty,
                      `${formatQty(Number(selected.draft.plannedQty) || 0)} ${unitOf(selected)}`,
                    ],
                  ]}
                />
              ) : (
                <>
                  {selected.planNo && (
                    <div className="erp-wo-plan-editor-title">
                      <span className="mono-cell">{selected.planNo}</span>
                    </div>
                  )}
                  <div className="erp-wo-plan-edit-fields">
                    <div className="field-cell" ref={planDateCellRef}>
                      <span className="field-label">
                        <label>{t.columns.planDate}</label>
                        <span className="required-mark" aria-hidden="true">
                          {' *'}
                        </span>
                      </span>
                      <DatePicker
                        min={plantToday()}
                        size="md"
                        aria-label={t.fieldLabel(nameOf(selected), t.columns.planDate)}
                        aria-required="true"
                        value={selected.draft.planDate || null}
                        invalid={errorText(selected.errors, 'planDate') !== undefined}
                        disabled={editDisabled}
                        onChange={(value) => onChange(selected.key, 'planDate', value)}
                      />
                      {workingDays.isError ? (
                        <p className="erp-wo-planning-day-notice" role="status">
                          {p.calendarFailedKeep}
                        </p>
                      ) : (
                        <PlanningDayNotice
                          day={
                            plantOf(selected)
                              ? workingDays.data?.get(
                                  planningDayKey(
                                    plantOf(selected)!,
                                    selected.draft.plannedLineId
                                      ? Number(selected.draft.plannedLineId)
                                      : null,
                                    selected.draft.planDate,
                                  ),
                                )
                              : undefined
                          }
                        />
                      )}
                    </div>
                    <div className="field-cell">
                      <TextField
                        containerClassName="erp-wo-plan-quantity-field"
                        size="md"
                        label={t.columns.plannedQty}
                        required
                        aria-label={t.fieldLabel(nameOf(selected), t.columns.plannedQty)}
                        inputMode="decimal"
                        trailingIcon={
                          <span className="erp-wo-unit-suffix">{unitOf(selected)}</span>
                        }
                        value={selected.draft.plannedQty}
                        error={errorText(selected.errors, 'plannedQty')}
                        disabled={editDisabled}
                        onChange={(event) =>
                          onChange(selected.key, 'plannedQty', event.target.value)
                        }
                      />
                      {offLotOf(selected) !== null && (
                        <p className="erp-wo-planning-day-notice" role="status">
                          {offLotOf(selected)}
                        </p>
                      )}
                    </div>
                    <div className="field-cell">
                      <label className="field-label" htmlFor={lineSelectId}>
                        {t.columns.line}
                      </label>
                      <Select
                        id={lineSelectId}
                        size="md"
                        aria-label={
                          selected.planNo
                            ? t.fieldLabel(selected.planNo, t.columns.line)
                            : t.columns.line
                        }
                        placeholder={p.linePlaceholder}
                        options={selectedLineOptions}
                        value={
                          selected.draft.plannedLineId === '' ? null : selected.draft.plannedLineId
                        }
                        disabled={editDisabled}
                        invalid={errorText(selected.errors, 'plannedLineId') !== undefined}
                        onChange={(value) => {
                          onChange(selected.key, 'plannedLineId', value);
                          if (value === '') onChange(selected.key, 'plannedShiftId', '');
                          else if (selected.draft.plannedShiftId === '') {
                            const first = firstShiftId(
                              planShifts.shiftsOf(plantOf(selected), processIdsOf(selected)),
                            );
                            if (first !== '') onChange(selected.key, 'plannedShiftId', first);
                          }
                        }}
                      />
                    </div>
                    <div className="field-cell">
                      <label className="field-label" htmlFor={shiftSelectId}>
                        {t.columns.shift}
                        {selected.draft.plannedLineId !== '' && (
                          <span className="required-mark" aria-hidden="true">
                            {' *'}
                          </span>
                        )}
                      </label>
                      <Select
                        id={shiftSelectId}
                        size="md"
                        aria-label={t.fieldLabel(nameOf(selected), t.columns.shift)}
                        placeholder={p.shiftPlaceholder}
                        options={shiftOptionsKeeping(
                          planShifts.shiftsOf(plantOf(selected), processIdsOf(selected)),
                          selected.draft.plannedShiftId,
                          planShifts.shiftName,
                        )}
                        value={
                          selected.draft.plannedShiftId === ''
                            ? null
                            : selected.draft.plannedShiftId
                        }
                        disabled={editDisabled || selected.draft.plannedLineId === ''}
                        invalid={errorText(selected.errors, 'plannedShiftId') !== undefined}
                        onChange={(value) => onChange(selected.key, 'plannedShiftId', value)}
                      />
                    </div>
                    {selected.draft.plannedLineId !== '' && (
                      <div className="field-cell">
                        <TextField
                          size="md"
                          label={s.setup}
                          aria-label={t.fieldLabel(nameOf(selected), s.setup)}
                          inputMode="numeric"
                          placeholder={s.autoSetup(autoSetup)}
                          value={selected.draft.setupMinutes ?? ''}
                          error={errorText(selected.errors, 'setupMinutes')}
                          disabled={editDisabled}
                          onChange={(event) =>
                            onChange(selected.key, 'setupMinutes', event.target.value)
                          }
                        />
                      </div>
                    )}
                  </div>
                </>
              )}
              {selected.confirmed && postponeButtonOf(selected) !== null && (
                <div className="erp-wo-plan-editor-actions">{postponeButtonOf(selected)}</div>
              )}
              {!selected.confirmed && (
                <div className="erp-wo-plan-editor-actions">
                  {postponeButtonOf(selected)}
                  {onSplit && (
                    <Button
                      size="md"
                      variant="outlined"
                      disabled={editDisabled || selected.isPending}
                      onClick={() => setSplitOpen(true)}
                    >
                      {p.split}
                    </Button>
                  )}
                  <Button
                    variant="text"
                    size="md"
                    aria-label={t.remove(nameOf(selected))}
                    disabled={disabled || selected.isPending}
                    onClick={() => onRemove(selected)}
                  >
                    {t.removeShort}
                  </Button>
                </div>
              )}
              {onSplit && !selected.confirmed && (
                <>
                  {splitOpen && (
                    <PlanSplitDialog
                      key={selected.key}
                      row={selected}
                      plantId={plantOf(selected)}
                      planName={selected.planNo ?? ''}
                      identity={rowIdentityOf?.(selected)}
                      lineName={lineName(selected.draft.plannedLineId)}
                      unit={unitOf(selected)}
                      decimalScale={rowDecimalScaleOf?.(selected) ?? distributionDecimalScale ?? 6}
                      onClose={() => setSplitOpen(false)}
                      onApply={(parts) => {
                        beforeAdded.current = new Set(rows.map((row) => row.key));
                        onSplit(selected, parts);
                        setSplitOpen(false);
                        setSelectAdded(true);
                      }}
                    />
                  )}
                </>
              )}
            </>
          )}
        </section>
      </AdjustableLayout>
      {slotPick !== null && onAddAt && (
        <PlanSlotEditor
          key={`${slotPick.slot.planDate}-${slotPick.slot.lineId}-${slotPick.slot.shiftId}`}
          anchor={slotPick.anchor}
          slot={slotPick.slot}
          plantId={plantId}
          remaining={remaining}
          unit={uomLabel}
          decimalScale={distributionDecimalScale}
          lotSize={distributionLotSize}
          cycle={distributionCycle}
          blockedReason={addBlockedReason}
          orderIds={currentOrderIds}
          {...(distributionItemId === undefined ? {} : { itemId: distributionItemId })}
          {...(distributionCycleOperations === undefined
            ? {}
            : { cycleOperations: distributionCycleOperations })}
          {...(processIds === undefined ? {} : { processIds })}
          shifts={planShifts.shiftsOf(plantId, processIds) ?? []}
          existing={rows.map((row) => ({
            ...row.draft,
            productionPlanId: row.productionPlanId,
            lineSequenceNo: row.lineSequenceNo ?? null,
            setupMinutes: setupMinutesOf(row.draft),
          }))}
          onClose={() => setSlotPick(null)}
          onAdd={(qty) => {
            beforeAdded.current = new Set(rows.map((row) => row.key));
            const { lineId } = slotPick.slot;
            if (!plannedGroups.has(lineId)) setKeptGroups((kept) => new Set([...kept, lineId]));
            onAddAt({
              planDate: slotPick.slot.planDate,
              lineId: slotPick.slot.lineId,
              shiftId: slotPick.slot.shiftId,
              qty,
            });
            setSlotPick(null);
            setSelectAdded(true);
          }}
        />
      )}
    </section>
  );
};
