import { CycleTimeSummary } from './cycle-time-summary';
import { durationLabel } from './duration-label';
import { isPastPlanningDate, pastPlanningDateMessage } from './planning-date-policy';
import { usePlanningDays, planningDayKey, PlanningDayNotice } from './planning-working-days';
import { WeeklyPlanCard } from './weekly-plan-card';
import { useProductionLineReferenceQuery } from '../../production-plan/reference-queries';
import { useWeeklyPlanContext, type WeeklyContextPlan } from './weekly-plan-context';
import { PlanViewSwitch } from './plan-view-switch';
import { MissingNotice } from './master-details';
import { planQuantities } from './plan-quantities';
import { PlanCreationTools } from './plan-creation-tools';
import type { PlanSplitPart } from '../../production-plan/quantity-split';
import { PlanSplitDialog } from './plan-split-dialog';
import {
  AlertBanner,
  Button,
  Chip,
  DatePicker,
  Icon,
  TextField,
  type Column,
} from '@crefle/web-ui';
import { messages, named } from '@omf-mes/i18n';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { AdjustableLayout } from './adjustable-layout';
import { AdjustableTable, AdjustableNativeTable } from './adjustable-table';
import { plantToday } from '../../../patterns/plant-time';
import { josa } from '../../../patterns/josa';
import { PagedSelect, Select } from '../../../patterns/select';
import type {
  ProductionPlanDraftErrors,
  ProductionPlanDraftField,
} from '../../production-plan/editor-model';
import {
  savedCycleOf,
  type ProductionPlanEditorStateRow,
} from '../../production-plan/editor-state';
import { formatQty } from './process-model';
import { planWeek, shiftPlanDate } from './plan-view-model';
import { useLineSource } from './reference-sources';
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
import { PlanSlotEditor, type PlanSlot } from './plan-slot-editor';
import { WHOLE_DAY, lineDayKey, lineShiftTakenBy, useTakenLineSlots } from './line-day-plans';
import { formatShortDate } from '../../../patterns/date-display';
import { firstShiftId, shiftHoursText, shiftOptions, usePlanShifts } from './plan-shifts';
import {
  isRestDay,
  type CycleOperation,
  type ScheduledDraft,
  type StandardCycle,
} from './segmented-distribution-model';

const t = messages.erpWorkOrderFlow.process.plan;
const ui = t.workspace;

export interface PlanLine {
  id: number;
  code: string;
  name: string;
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
  rowIdentityOf?: (row: ProductionPlanEditorStateRow) => {
    orderNo: string;
    itemCode: string;
    itemName: string;
  };
  planGroups?: readonly PlanOrderGroup[];
  rows: ProductionPlanEditorStateRow[];
  orderQty: number;
  confirmedQty?: number | null;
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
  /** 편집 창에서 ERP W/O · 품목을 되풀이하지 않는다 — 화면 머리에 이미 있는 ERP W/O 하나짜리 편성. */
  hideEditorIdentity?: boolean;
  /**
   * 주간 편성의 품목 — ERP W/O 하나짜리 편성은 품목이 하나뿐이라 제목 아래에 한 번 두고, 칸 카드에는 수량만 둔다(사용자 지시
   * 2026-12-02). 없으면(여러 ERP W/O 편성) 카드마다 품목을 둔다.
   */
  boardItem?: { code: string; name: string };
  hideTotals?: boolean;
  /** 수량 막대와 같은 줄 오른쪽 끝에 두는 동작(변경 이력 — 사용자 지시 2026-12-02 「계획 수량이랑 같은 행에」). */
  progressAction?: ReactNode;
  hideBoardTotal?: boolean;
  hideTools?: boolean;
  /**
   * 확정한 계획의 동작 — 확정 취소(사용자 지시 2026-12-03). 확정을 마쳐 더 편성할 수량이 없으면 분배 단추(수동 · 자동 분배)
   * 대신 이것만 둔다(null 이면 그 자리를 비운다). `confirmedActionBeside` 면 분배 단추를 두고 그 앞에 둔다 — 확정 계획이
   * 있어도 W/O 취소 · ERP 수량 변경으로 미계획 수량이 남은 경우(#250). 확정 계획이 없으면 주지 않는다.
   */
  confirmedAction?: ReactNode;
  confirmedActionBeside?: boolean;
  /**
   * 판의 빈 칸을 눌러 계획을 바로 넣는다(사용자 결정 2026-12-03 「수동 분배 C안」). 주면 달력 판은 쓸 수 있는 생산 라인을
   * 계획이 없어도 줄로 보이고, 빈 칸에 [+]를 둔다. 달력 보기에서는 [수동 분배] 단추 대신 안내 글이다.
   */
  onAddAt?: (slot: { planDate: string; lineId: string; shiftId: string; qty: string }) => void;
  /** 빈 칸에서 넣을 수 없는 까닭(기본 BOM · Routing 확인 필요) — 입력 창이 보이고 [추가]를 막는다. */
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
  distributionDecimalScale?: number;
  /** 병목 공정의 표준 C/T 와 기준 수량. 받는 중이면 `undefined`, 정해지지 않았으면 `null`. */
  distributionCycle?: StandardCycle | null;
  /** Routing 공정마다 표준 C/T 와 금형 필요 여부 — 자동 분배가 라인 기본 금형의 사용 캐비티로 기준 수량을 정한다. */
  distributionCycleOperations?: readonly CycleOperation[];
  /** 분배할 품목 — 생산 전환 판정과 라인 기본 금형을 물을 때 쓴다. */
  distributionItemId?: number;
  distributionCycleTimeUnavailable?: boolean;
  onDistributionDirtyChange?: (dirty: boolean) => void;
  onSplit?: (row: ProductionPlanEditorStateRow, parts: PlanSplitPart[]) => void;
  onChange: (key: string, field: ProductionPlanDraftField, value: string) => void;
  onRemove: (row: ProductionPlanEditorStateRow) => void;
  /**
   * 그 줄의 날짜 · 라인 · 교대가 다른 계획과 겹치면 안내 문장(사용자 지시 2026-12-02 「선택 계획 편집에서도 막아」).
   * 교대 칸 아래 보인다. 저장 · 확정 잠금은 부르는 쪽(하단 바)이 한다.
   */
  slotConflictOf?: (row: ProductionPlanEditorStateRow) => string | undefined;
}

const errorText = (errors: ProductionPlanDraftErrors, field: ProductionPlanDraftField) => {
  const error = errors[field];
  return error === undefined
    ? undefined
    : typeof error === 'object'
      ? error.message
      : t.errors[error];
};

/** T-W-C: 조회·편집 보기만 바꾸며 저장·확정은 기존 편집 세션과 하단 바를 그대로 쓴다. */
/** 생산계획 상세 — 고칠 수 없는 계획(확정 · 다른 ERP W/O)의 값을 이름 · 값 두 열 표로(사용자 지시 2026-12-02). */
const PlanFactsTable = ({
  label,
  rows,
}: {
  label: string;
  rows: readonly (readonly [string, string])[];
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

/**
 * 주 보기 기본 열 폭(px) — 날짜 칸은 수량 카드 「1,000 EA」가 들어가는 92px 부터, 남는 폭은 열마다 나눠 판을 채운다. 주
 * 합계 열은 96px.
 */
/** 주간 편성 한 칸(라인 · 날 · 교대)의 열쇠. */
const cellKeyOf = (group: string, date: string, shiftId: string): string =>
  `${group}|${date}|${shiftId}`;

/** 줄을 칸 열쇠별로 모은다 — 칸 안 차례는 원래 차례 그대로. */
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
  planGroups,
  distributionOrderLabel,
  distributionIdentity,
  distributionStartDate,
  distributionLines,
  distributionDecimalScale,
  distributionCycle,
  distributionCycleOperations,
  distributionItemId,
  distributionCycleTimeUnavailable,
  onDistributionDirtyChange,
  onSplit,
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
  orderNameOf,
  orderContextOf,
  rowUomLabelOf,
  rowDecimalScaleOf,
  onChange,
  onRemove,
  slotConflictOf,
}: PlanStepProps) => {
  const [localView, setView] = useState('week');
  /* 편성 판 — 편집 창을 화면 안에 두려고 위치를 잰다. 판이 새로 그려져도 다시 붙는다. */
  const board = useObservedWidth<HTMLElement>();
  const boardRef = board.element;

  useEffect(() => {
    const layout = boardRef.current?.closest<HTMLElement>('.erp-wo-plan-layout');
    const scrollport = layout?.closest<HTMLElement>('.process-page-body, .erp-wo-multi-body');
    if (!layout || !scrollport) return;
    let frame = 0;
    // 바깥 페이지와 본문이 함께 스크롤되어도 현재 보이는 영역 안에 편집기를 둔다.
    const measure = () => {
      const rect = scrollport.getBoundingClientRect();
      layout.style.setProperty('--plan-sticky-top', `${Math.max(12, 12 - rect.top)}px`);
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
  /* 고른 계획을 다시 눌러 풀었다 — 값은 그때 보던 주(계획일). 첫 계획을 저절로 다시 고르지 않는다. */
  const [clearedWeekOf, setClearedWeekOf] = useState<string | null>(null);
  const [selectAdded, setSelectAdded] = useState(false);
  const beforeAdded = useRef<ReadonlySet<string> | null>(null);
  const previousAddRequest = useRef(addRequest);
  const [anchor, setAnchor] = useState<string | null>(null);
  /* 보는 단위 — 주(기본) · 월(사용자 결정 2026-12-02). */
  const [boardUnit, setBoardUnit] = useState<BoardUnit>('week');
  const editorId = useId();
  const layoutToolsId = layoutToolsTargetId ?? `${editorId}-layout-tools`;
  const lineSource = useLineSource(plantId);
  const lineSelectId = useId();
  const shiftSelectId = useId();
  const displayLines = useProductionLineReferenceQuery(plantId);
  /* 교대(사용자 결정 2026-12-02) — 라인을 고르면 필수. 한 라인 · 한 날 · 한 교대에는 계획 하나(line-day-plans.ts). */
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
  /* 확정한 계획은 「편성 완료」, 그 밖의 상태(종료 등)는 서버 이름 그대로(사용자 지시 2026-12-03 「계획 확정 → 편성 완료」). */
  const stateNameOf = (code: string) =>
    code === 'CONFIRMED' ? ui.confirmedState : statusNameOf(code);
  const nameOf = (row: ProductionPlanEditorStateRow) => row.planNo ?? t.newRow(row.displayNo);
  /** 라인 표기 — 기본은 「이름 (코드)」, 선택 계획 편집의 선택칸은 이름만(사용자 지시 2026-12-02). */
  const lineName = (value: string, withCode = true) => {
    const line = lines.find((line) => String(line.id) === value);
    const known = displayLines.data?.items.find((line) => String(line.productionLineId) === value);
    return line
      ? withCode
        ? named(line.name, line.code)
        : line.name
      : known
        ? withCode
          ? named(known.lineName, known.lineCode)
          : known.lineName
        : value
          ? `생산 라인 ID ${value}`
          : ui.unassigned;
  };
  /*
   * 보는 날 — 주는 월~일 7일 고정(날짜 칸은 판 폭에 맞춰 넓어진다), 월은 1일~말일(사용자 결정 2026-12-02 「주 · 월 단위, 월은
   * A안」). 판 폭만큼 날 수를 늘리던 것은 그만둔다.
   */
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
  const contextUnit = (plan: WeeklyContextPlan) =>
    contextUnitLabelOf?.(plan.uomId) || `단위 ${plan.uomId}`;
  /* 빈 칸에서 넣을 수 있으면 쓸 수 있는 생산 라인을 계획이 없어도 줄로 둔다 — 넣을 자리가 보여야 한다(C안). */
  const addLines = onAddAt ? (distributionLines ?? lines) : [];
  const groups = [
    ...new Set([
      ...addLines.map((line) => String(line.id)),
      ...rows.map((row) => row.draft.plannedLineId),
      ...contextRows.map((row) => (row.plannedLineId === null ? '' : String(row.plannedLineId))),
    ]),
  ];
  const [slotPick, setSlotPick] = useState<{ slot: PlanSlot; anchor: HTMLElement } | null>(null);
  /* 보이는 기간에 다른 ERP W/O 계획이 찬 칸 — 빈 칸 [+] 대신 회색 칩(수동 입력 C안). 자동 분배와 같은 조회를 나눠 쓴다. */
  const boardTaken = useTakenLineSlots(
    plantId != null ? [plantId] : [],
    week[0] ?? '',
    week.at(-1) ?? '',
    currentOrderIds,
    onAddAt !== undefined,
  );

  /*
   * 주간 편성 줄은 생산 라인 × 교대 — 라인마다 공장의 교대를 위(시작 시각 이른 교대) · 아래로 나눈다(사용자 지시 2026-12-02 「주/야
   * 칸을 위/아래로」). 공장 교대에 없는 교대 · 교대가 비어 있는 계획은 그 아래 줄에 따로 둔다.
   */
  const shiftRowsOf = (group: string) => {
    const known = planShifts.shiftsOf(plantOfGroup(group)) ?? [];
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
      ...known.map((shift) => ({
        id: String(shift.id),
        label: shift.name,
        time: `${shift.startTime.slice(0, 5)}~${shift.endTime.slice(0, 5)}`,
      })),
      ...extra.map((id) => ({
        id,
        label: id === '' ? '교대 미지정' : planShifts.shiftName(id),
        time: undefined,
      })),
    ];
    return shiftRows.length > 0 ? shiftRows : [{ id: '', label: '교대 미지정', time: undefined }];
  };
  /* 교대 열은 생산 라인 열 바로 옆에 붙어 가로로 넘겨도 남는다 — 생산 라인 열 폭(사용자가 끌어 바꾼다)을 재서 쓴다. */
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
  /*
   * 쉬는 날 — 자동 분배와 같은 판정(캘린더 휴일, 캘린더가 정해지지 않았으면 일요일). 주간 편성에서 빗금으로 보인다(사용자
   * 지시 2026-12-02 「휴일에 해칭 표시」).
   */
  /*
   * 주간 편성 한 칸(라인 · 날 · 교대)의 이 화면 계획과 다른 ERP W/O 계획. 칸마다 전체 계획을 거르지 않고 한 번 칸별로 모아 둔다
   * (성능 점검 중-2 — 월 보기는 라인 × 31일 × 교대 칸마다 두세 번 불렀다).
   */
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
  const restDayOf = (group: string, date: string) => {
    const day = dayOfGroup(group, date);
    return isRestDay(date, day === undefined ? undefined : { date, statusCode: day.statusCode });
  };

  const quantities = planQuantities(orderQty, confirmedQty, rows);
  const total = quantities.confirmed + quantities.draft;
  const draftQty = quantities.draft;
  const remaining = quantities.remaining;
  const choose = (row: ProductionPlanEditorStateRow) => {
    setContextSelection(null);
    setClearedWeekOf(null);
    setSelectedKey(row.key);
    onSelectedKeyChange?.(row.key);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(revealEditor);
  };
  /* 고른 계획(다른 ERP W/O 계획 포함)을 다시 누르면 푼다 — 보던 주는 그대로 둔다(목록 공통). */
  const unpick = () => {
    setContextSelection(null);
    setClearedWeekOf(week[0] ?? plantToday());
  };
  const toggle = (row: ProductionPlanEditorStateRow) => {
    if (!contextPlan && row.key === selected?.key) unpick();
    else choose(row);
  };
  /* 다른 ERP W/O 계획 — 눌러 상세를 보고, 다시 누르면 푼다(주 · 월 보기 공통). */
  const pickContext = (plan: WeeklyContextPlan) => {
    if (contextPlan?.productionPlanId === plan.productionPlanId) {
      unpick();
      return;
    }
    setContextSelection(plan.productionPlanId);
    requestAnimationFrame(revealEditor);
  };
  const columns: Column<ProductionPlanEditorStateRow>[] = [
    ...(orderNameOf && !planGroups
      ? [
          {
            key: 'order',
            header: 'ERP W/O / 품목',
            width: '12rem',
            render: (row: ProductionPlanEditorStateRow) => (
              <span className="erp-wo-plan-order">{orderNameOf(row)}</span>
            ),
          },
        ]
      : []),
    /*
     * 목록 열 순서 — 계획일 · 생산 라인 · 교대 · 생산량 · 예상 소요시간 · 표준 C/T · 기준 수량 · 상태. 계획번호 열은 두지 않고,
     * 계획일은 YY.MM.DD, 생산 라인은 이름만, 소요시간 값에는 「예상」을 붙이지 않는다(사용자 지시 2026-12-02).
     */
    {
      key: 'planDate',
      header: t.columns.planDate,
      align: 'center',
      width: '6rem',
      render: (row) => formatShortDate(row.draft.planDate),
    },
    {
      key: 'line',
      header: t.columns.line,
      render: (row) => (
        <span className="erp-wo-complete-value" title={lineName(row.draft.plannedLineId, false)}>
          {lineName(row.draft.plannedLineId, false)}
        </span>
      ),
    },
    {
      key: 'shift',
      header: t.columns.shift,
      align: 'center',
      render: (row) => (
        <span className="nowrap-cell">{planShifts.shiftName(row.draft.plannedShiftId)}</span>
      ),
    },
    {
      key: 'plannedQty',
      header: t.columns.plannedQty,
      width: '6rem',
      align: 'end',
      render: (row) => `${formatQty(Number(row.draft.plannedQty) || 0)} ${unitOf(row)}`,
    },
    ...(cycleTimeFor
      ? [
          {
            key: 'cycleTime',
            header: '예상 소요시간',
            align: 'end' as const,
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
          /* 표준 C/T 는 「N초」만, 기준 수량은 열을 따로(사용자 지시 2026-12-02). */
          {
            key: 'standardCycleTime',
            header: '표준 C/T',
            align: 'end' as const,
            render: (row: ProductionPlanEditorStateRow) => {
              const cycle = savedCycleOf(row) ?? cycleTimeFor(row);
              return cycle === undefined
                ? '—'
                : cycle === null
                  ? '미설정'
                  : `${formatQty(cycle.seconds)}초`;
            },
          },
          {
            key: 'cycleQty',
            header: '기준 수량',
            align: 'end' as const,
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
      align: 'center',
      width: '6rem',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.confirmed ? 'success' : 'idle'}>
          {row.confirmed ? stateNameOf(row.statusCode) : unconfirmedLabel}
        </Chip>
      ),
    },
  ];

  /*
   * 오늘 열만 옅게 칠한다. 주말이라고 칠하지 않는다 — 휴일이 아닌 토요일은 평일과 같은 흰 바탕, 쉬는 날은 칸 빗금으로 본다
   * (사용자 지시 2026-12-02).
   */
  const today = plantToday();
  /* 요일 번호 — 월요일 0 · 일요일 6(`ui.weekdays` 순서). */
  const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const dayClass = (date: string): string | undefined => (date === today ? 'is-today' : undefined);
  /* 머리 날짜를 빨갛게 — 보이는 라인 중 하나라도 쉬면, 라인이 없으면 일요일만(자동 분배 미리보기와 같다). */
  const restHeaderOf = (date: string) =>
    groups.length ? groups.some((group) => restDayOf(group, date)) : weekdayOf(date) === 6;
  /* 이 화면 계획의 그날 생산량 합 — 일 합계 · 주 합계. */
  const dayTotalOf = (date: string) =>
    rows
      .filter((row) => row.draft.planDate === date)
      .reduce((acc, row) => acc + (Number(row.draft.plannedQty) || 0), 0);
  const outsideWeek = rows.filter((row) => !week.includes(row.draft.planDate));
  /*
   * 다른 주(달)의 계획은 주마다 묶어 「12월 2주 · 780 EA」 하나로(사용자 지시 2026-12-03 「주 단위로 합산」). 누르면 그 주의 첫
   * 계획을 고르고 그 주로 간다. 단위가 섞이면 수량은 적지 않는다. 계획일이 비면 「계획일 미정」.
   */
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
      const name = monday === '' ? '계획일 미정' : weekLabel(monday);
      return {
        key: monday || 'none',
        rows: groupRows,
        label: units.length === 1 ? `${name} (${formatQty(sum)} ${units[0]})` : name,
      };
    });
  /* 주 ↔ 월 · 앞뒤 · 오늘 — 고른 계획 대신 이 날이 든 기간을 본다. */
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
  /* 월 보기 칸 — 좁아서 수량만(「1.2k」), 정확한 값은 접근 이름 · 편집 창(사용자 결정 2026-12-02 「A안」). */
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
        {compactQty(qty)}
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
      aria-label={`${plan.planNo} 상세 확인, ${formatQty(plan.plannedQty)} ${contextUnit(plan)}`}
      onClick={() => pickContext(plan)}
    >
      {compactQty(plan.plannedQty)}
    </button>
  );
  /*
   * 빈 칸의 [+] — 이 칸(라인 · 날 · 교대)에 계획을 바로 넣는다(사용자 결정 2026-12-03 「수동 분배 C안」). 남은 수량이 있고 지나지
   * 않은 근무일의 빈 칸에만. 다른 ERP W/O 계획이 찬 칸인지는 입력 창이 서버에 묻는다(전체 편성 보기를 켜지 않아도).
   */
  const shiftNameOf = (group: string, shiftId: string) =>
    shiftRowsOf(group).find((shiftRow) => shiftRow.id === shiftId)?.label ??
    planShifts.shiftName(shiftId);
  const slotAddButton = (group: string, date: string, shiftId: string, shiftName: string) => {
    if (
      onAddAt === undefined ||
      group === '' ||
      shiftId === '' ||
      isPastPlanningDate(date) ||
      restDayOf(group, date) ||
      cellRowsOf(group, date, shiftId).length > 0 ||
      cellContextOf(group, date, shiftId).length > 0
    )
      return null;
    /*
     * 다른 ERP W/O 계획이 찬 칸은 [+] 대신 회색 칩(그 ERP W/O 번호 · 생산량) — 누른 뒤에야 막히지 않게(사용자 결정 2026-12-03
     * 「수동 입력 C안」). 전체 편성 보기를 켜면 그 계획 카드가 대신 보인다.
     */
    const takenBy = boardTaken.data
      ? lineShiftTakenBy(boardTaken.data.taken, date, group, shiftId)
      : undefined;
    if (takenBy !== undefined) {
      const key = lineDayKey(date, group);
      const qtyDay = boardTaken.data?.quantities.get(key);
      const qty = qtyDay?.get(shiftId) ?? qtyDay?.get(WHOLE_DAY);
      const codeDay = boardTaken.data?.codes.get(key);
      /* 칩에는 ERP W/O 번호가 아니라 그 계획의 품목코드(사용자 지시 2026-12-03 — 자동 분배 달력과 같다). */
      const code = codeDay?.get(shiftId) ?? codeDay?.get(WHOLE_DAY) ?? takenBy;
      return (
        /* 잘렸으면 커서를 올려 전체(품목코드 · 생산량 · 그 ERP W/O)를 본다. */
        <CutHint className="erp-wo-slot-taken" text={`${code} ${formatQty(qty ?? 0)} (${takenBy})`}>
          <span data-cut-text="">{code}</span>
          {qty !== undefined && <b>{formatQty(qty)}</b>}
        </CutHint>
      );
    }
    if (disabled || remaining <= 0) return null;
    const picked =
      slotPick?.slot.planDate === date &&
      slotPick.slot.lineId === group &&
      slotPick.slot.shiftId === shiftId;
    const name = lineName(group, false);
    return (
      <button
        type="button"
        className="erp-wo-slot-add"
        data-picked={picked || undefined}
        aria-expanded={picked}
        aria-label={`${dotDate(date)} ${name} ${shiftName} 계획 추가`}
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
      </button>
    );
  };
  const editDisabled = disabled || selected?.confirmed === true;
  /* 고칠 수 없는 계획(다른 ERP W/O · 확정)에는 「편집」이라고 쓰지 않는다. */
  const editorTitle = contextPlan || selected?.confirmed ? '생산계획 상세' : ui.editor;

  const pastDrafts = disabled
    ? []
    : rows.filter(
        (row) =>
          isPastPlanningDate(row.draft.planDate) &&
          (!row.confirmed ||
            (row.productionPlanId !== null && pastConfirmedPlanIds.includes(row.productionPlanId))),
      );
  const pastDraft = pastDrafts[0];
  /*
   * [계획일 수정] — 그 계획을 고르고 그 주로 판을 옮긴 뒤 계획일 달력을 바로 연다. 이미 골라 둔 계획이면 고르기만 해서는
   * 아무 변화가 없었다(사용자 지시 2026-12-08 「계획일 수정 눌러도 아무 일 안 일어남」).
   */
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
  /*
   * 보기 · 배치 전환 — 수량 칸이 있으면 그 줄 오른쪽, 없으면 편성 도구 줄 왼쪽, 편성 도구도 없으면(여러 ERP W/O 편성) 배치
   * 바로 위. 한 곳에만 그린다(배치 단추가 그 자리 id 로 붙는다).
   */
  const viewSwitch = !viewMode ? (
    <PlanViewSwitch value={view} onChange={setView} layoutToolsId={layoutToolsId} />
  ) : undefined;
  const viewInSummary = !hideTotals && !hideTools;
  const weekShiftHours = shiftHoursText(planShifts.shiftsOf(plantId));
  const dayTotalUnit = !hideTotals
    ? uomLabel
    : !hideBoardTotal && rows[0]
      ? unitOf(rows[0])
      : undefined;
  return (
    <section className="erp-wo-plan-workspace" aria-label={t.heading}>
      {/*
       * 편성 머리 줄 하나(사용자 지시 2026-12-02) — 편성 판 위에는 수량 칸(한 줄로 펼침)과 오른쪽 끝 변경 이력 · 보기 · 배치
       * 전환, 편집 카드 위에는 수동 · 자동 분배. 두 칸이 아래 카드 열과 폭을 맞춰 카드 바로 위에 붙는다. 수량 칸이나 편성 도구가
       * 없는 화면(여러 ERP W/O 편성)은 예전처럼 줄마다 따로(`display: contents`).
       */}
      {/* 변경 이력은 편성 머리 줄 한 줄 위 오른쪽 끝(사용자 지시 2026-12-02). */}
      {!hideTotals && progressAction && (
        <div className="erp-wo-plan-history-row">{progressAction}</div>
      )}
      <div className={`erp-wo-plan-toolbar${viewInSummary ? ' is-merged' : ''}`}>
        {!hideTotals && (
          /*
           * 계획 수량 칸 셋 — 진행 막대 대신 숫자를 크게(사용자 지시 2026-12-02 「프로그레스바 제거, 시인성 · 가독성」). 기준인
           * 계획 수량(ERP W/O 수량)을 맨 앞에, 계획량 · 미계획 순. 확정은 계획 전체를 한 번에 하므로 확정 계획량과 미확정
           * 계획량이 함께 있지 않다 — 칸 하나에 지금 상태 이름(확정 · 미확정)으로 둔다(사용자 지시 2026-12-02 「지표 줄여」).
           * 미계획이 남으면 그 칸을 노란 바탕으로, 넘치면 넘친 수량을 빨간 숫자로(문장 경고는 아래 줄 한 곳에만). 변경 이력은
           * 같은 줄 오른쪽 끝.
           */
          <div className="erp-wo-plan-progress-row">
            <dl className="erp-wo-plan-progress erp-wo-plan-summary" aria-label="계획 수량">
              {(
                [
                  ['order', ui.orderQty, orderQty],
                  quantities.confirmed > 0 && draftQty > 0
                    ? (['planned', ui.plannedQty, total] as const)
                    : quantities.confirmed > 0
                      ? (['confirmed', ui.confirmedQty, quantities.confirmed] as const)
                      : (['draft', ui.draftQty, draftQty] as const),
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
                    {/* 공백은 읽을 때만(「300 EA」) — 칸 안 간격은 CSS gap. */}
                    {qty != null && uomLabel && (
                      <>
                        {' '}
                        <span>{uomLabel}</span>
                      </>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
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
                  orders={[
                    {
                      id: 'single',
                      ...distributionIdentity,
                      ...(plantId !== null ? { plantId } : {}),
                      label: distributionOrderLabel ?? '현재 ERP W/O',
                      unit: uomLabel,
                      decimalScale: distributionDecimalScale,
                      bottleneckCycleTimeSec:
                        distributionCycle === undefined
                          ? undefined
                          : (distributionCycle?.seconds ?? null),
                      cycleQty: distributionCycle?.qty,
                      ...(distributionCycleOperations
                        ? { cycleOperations: distributionCycleOperations }
                        : {}),
                      ...(distributionItemId === undefined ? {} : { itemId: distributionItemId }),
                      cycleTimeUnavailable: distributionCycleTimeUnavailable,
                      pending: Math.max(0, remaining ?? orderQty - total),
                      lines: distributionLines ?? lines,
                      startDate: distributionStartDate,
                      lineId: rows.at(-1)?.draft.plannedLineId,
                    },
                  ]}
                  orderIds={currentOrderIds}
                  /*
                   * 고칠 수 있는 계획(편성 중 · 지나지 않은 날 — 저장 여부와 상관없이)은 자동 분배 창이 지금 분배로 보인다
                   * (사용자 지시 2026-12-03 「편성 수정 뒤 자동 분배에 지금 분배가 보이지 않음」). 다시 적용해 빠지는 저장된
                   * 계획은 판의 [삭제]처럼 서버에서 지운다.
                   */
                  existing={rows.map((row) => ({
                    ...row.draft,
                    owner: 'single',
                    ...(!row.confirmed &&
                    !row.isPending &&
                    !isPastPlanningDate(row.draft.planDate, today)
                      ? { draftKey: row.key }
                      : {}),
                  }))}
                  disabled={disabled}
                  onDirtyChange={onDistributionDirtyChange}
                  onApply={(drafts, replace) => {
                    /* 다시 적용 — 지난 분배로 넣은 저장 전 줄을 고치거나 뺀다(사용자 지시 2026-12-02). */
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
      {pastDraft && (
        <AlertBanner
          variant="warning"
          title={
            pastDraft.confirmed
              ? '편성을 마친 미배포 계획의 계획일이 지났습니다. 계획 담당자에게 일정 변경을 요청하세요.'
              : pastDrafts.length > 1
                ? `계획일이 지난 계획이 ${pastDrafts.length}건 있습니다. 오늘 이후 날짜로 수정하세요.`
                : pastPlanningDateMessage()
          }
          action={
            <Button variant="outlined" onClick={() => fixPastDate(pastDraft)}>
              {pastDraft.confirmed ? '계획 확인' : '계획일 수정'}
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
        label="생산계획"
        toolsTargetId={layoutToolsId}
        ratio={0.75}
        className="erp-wo-plan-layout"
      >
        <section
          className="pane erp-wo-plan-board"
          ref={board.ref}
          aria-label={view === 'week' ? ui.week : ui.grid}
        >
          {/* 주간 편성은 제목 오른쪽에 보는 주를 두고, 같은 줄 끝에 주 넘김 단추를 둔다(사용자 지시 2026-11-27). */}
          {view === 'week' ? (
            <div className="erp-wo-week-heading">
              <h2 className="section-title erp-wo-plan-board-title">{ui.weekHeading}</h2>
              {/*
               * 보는 기간 — 주는 「12월 1주 11.30 ~ 12.06」(목요일이 든 달의 몇째 주), 월은 「2026년 12월 12.01 ~ 12.31」(사용자
               * 결정 2026-12-02).
               */}
              <span className="erp-wo-week-range">
                <strong>
                  {boardUnit === 'month'
                    ? monthLabel(weekStart ?? today)
                    : weekLabel(weekStart ?? today)}
                </strong>
                {weekStart && weekEnd && (
                  <span className="erp-wo-week-dates">
                    {dotDate(weekStart)} ~ {dotDate(weekEnd)}
                  </span>
                )}
              </span>
              <div className="erp-wo-week-actions">
                {/* 머리 줄 단추는 옆 붙임 단추(보기 · 배치)와 같은 모양(사용자 지시 2026-12-06). */}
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
                  전체 편성 보기
                </button>
                {/*
                 * 주 ↔ 월 — 주에서 월로는 그 주 목요일이 든 달, 월에서 주로는 오늘이 그 달이면 이번 주, 아니면 그 달 첫 주.
                 */}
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
                <button
                  type="button"
                  className="erp-wo-week-action"
                  onClick={() => showPeriod(today)}
                >
                  {ui.today}
                </button>
                <div className="erp-wo-week-step">
                  <button
                    type="button"
                    className="erp-wo-week-action is-icon"
                    aria-label={boardUnit === 'month' ? ui.previousMonth : ui.previousWeek}
                    title={boardUnit === 'month' ? ui.previousMonth : ui.previousWeek}
                    onClick={() => shiftPeriod(-1)}
                  >
                    <Icon name="chevron_left" size={18} />
                  </button>
                  <button
                    type="button"
                    className="erp-wo-week-action is-icon"
                    aria-label={boardUnit === 'month' ? ui.nextMonth : ui.nextWeek}
                    title={boardUnit === 'month' ? ui.nextMonth : ui.nextWeek}
                    onClick={() => shiftPeriod(1)}
                  >
                    <Icon name="chevron_right" size={18} />
                  </button>
                </div>
                {viewSwitch}
              </div>
            </div>
          ) : (
            <div className="erp-wo-week-heading">
              <h2 className="section-title erp-wo-plan-board-title">{ui.gridHeading}</h2>
              {viewSwitch && <div className="erp-wo-week-actions">{viewSwitch}</div>}
            </div>
          )}
          {/*
           * 제목 아래 줄 — 품목코드 · 품목명을 이름표와 함께 굵게(사용자 지시 2026-12-02 「강조 · 명시적으로」), 오른쪽 끝에
           * 전체 편성 범례(켰을 때만). 범례가 따로 한 줄을 차지하지 않는다.
           */}
          {view === 'week' && (boardItem || showAll || weekShiftHours) && (
            <div className="erp-wo-week-subhead">
              {boardItem && (
                <dl className="erp-wo-week-item">
                  <div>
                    <dt>품목코드</dt>
                    <dd>{boardItem.code}</dd>
                  </div>
                  <div>
                    <dt>품목명</dt>
                    <dd>{boardItem.name}</dd>
                  </div>
                </dl>
              )}
              {/* 교대 시간은 표 줄마다 두지 않고 여기 한 번(사용자 지시 2026-12-02). */}
              {weekShiftHours && <span className="erp-wo-week-shifts">{weekShiftHours}</span>}
              {showAll && (
                <div className="erp-wo-week-legend" aria-label="편성 범례">
                  <span>현재 편성</span>
                  <span className="is-other">다른 W/O</span>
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
                      aria-label={`${group.orderNo} 생산계획`}
                    >
                      <div className="erp-wo-plan-group-heading">
                        <Button
                          size="sm"
                          variant="text"
                          aria-expanded={expanded}
                          aria-label={`${group.orderNo} 계획 ${expanded ? '접기' : '펼치기'}`}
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
                        <span className="field-note">계획 {groupRows.length}건</span>
                        <Button
                          size="sm"
                          variant="outlined"
                          aria-label={`${group.orderNo} 수동 분배`}
                          disabled={disabled || group.addDisabled}
                          onClick={group.onAdd}
                        >
                          수동 분배
                        </Button>
                      </div>
                      <dl className="erp-wo-selected-item-fields">
                        <div>
                          <dt>품목 코드</dt>
                          <dd>{group.itemCode}</dd>
                        </div>
                        <div>
                          <dt>품목명</dt>
                          <dd>{group.itemName}</dd>
                        </div>
                      </dl>
                      {group.summary}
                      {expanded && (
                        <AdjustableTable
                          storageKey="omf-mes:work-planning:group-plan-columns:v1"
                          className="erp-wo-plan-grid"
                          columns={columns}
                          rows={groupRows}
                          getRowId={(row) => row.key}
                          activeId={selected?.key}
                          rowLabel={(row) => nameOf(row)}
                          onActivate={toggle}
                          empty={<MissingNotice title={t.empty} />}
                        />
                      )}
                    </section>
                  );
                })}
              </div>
            ) : (
              <AdjustableTable
                storageKey="omf-mes:work-planning:plan-columns"
                className="erp-wo-plan-grid"
                columns={columns}
                rows={rows}
                getRowId={(row) => row.key}
                activeId={selected?.key}
                rowLabel={(row) => nameOf(row)}
                onActivate={toggle}
                empty={<MissingNotice title={t.empty} />}
              />
            )
          ) : (
            <>
              {showAll && context.isPending && (
                <span role="status" className="visually-hidden">
                  전체 편성 조회 중
                </span>
              )}
              {showAll && context.isError && (
                <AlertBanner
                  variant="error"
                  title="전체 편성을 조회하지 못했습니다"
                  action={
                    <Button size="sm" variant="outlined" onClick={() => void context.refetch()}>
                      다시 조회
                    </Button>
                  }
                >
                  현재 편성은 계속 편집할 수 있습니다.
                </AlertBanner>
              )}
              {boardUnit === 'month' ? (
                <MonthPlanBoard
                  dates={week}
                  today={today}
                  groups={groups}
                  lineName={(group) => lineName(group, false)}
                  shiftRowsOf={shiftRowsOf}
                  restDayOf={restDayOf}
                  restHeaderOf={restHeaderOf}
                  emptyOf={(group, date, shiftId) =>
                    cellRowsOf(group, date, shiftId).length === 0 &&
                    cellContextOf(group, date, shiftId).length === 0
                  }
                  renderCell={(group, date, shiftId) => (
                    <>
                      {cellRowsOf(group, date, shiftId).map(monthChip)}
                      {cellContextOf(group, date, shiftId).map(monthContextChip)}
                      {slotAddButton(group, date, shiftId, shiftNameOf(group, shiftId))}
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
              ) : (
                <div ref={weekScrollRef} className="erp-wo-week-scroll">
                  <AdjustableNativeTable
                    storageKey="omf-mes:work-planning:week-columns:v8"
                    className="erp-wo-week-table"
                    /* 월~일 7일, 남는 폭은 열마다 나눠 판을 채운다. 단위가 하나면 오른쪽에 주 합계 열. */
                    widths={[
                      WEEK_LINE_COL,
                      WEEK_SHIFT_COL,
                      ...week.map(() => WEEK_DAY_COL),
                      ...(dayTotalUnit === undefined ? [] : [WEEK_TOTAL_COL]),
                    ]}
                    labels={[
                      t.columns.line,
                      t.columns.shift,
                      /*
                       * 날짜와 요일은 한 줄 「12.02 수」(자동 분배 미리보기와 같은 점 표기) — 오늘은 열 색으로, 쉬는 날은 빨간
                       * 글자로 본다(사용자 지시 2026-12-02).
                       */
                      ...week.map((date) => (
                        <span
                          key={date}
                          className={
                            [dayClass(date), restHeaderOf(date) ? 'is-rest' : undefined]
                              .filter(Boolean)
                              .join(' ') || undefined
                          }
                        >
                          {`${dotDate(date)} ${ui.weekdays[weekdayOf(date)] ?? ''}`}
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
                    {groups.map((group) => {
                      const shiftRows = shiftRowsOf(group);
                      /*
                       * 그 라인의 교대 칸이 모두 빈 휴일은 세로로 합쳐 「휴일」을 한 번만 보인다(사용자 지시 2026-12-02). 지난 날의 빈
                       * 칸도 빗금이고 같은 방식으로 합친다(사용자 지시 2026-12-03 「지난 날짜에 편성이 없는 칸은 해칭」). 계획이 하나라도
                       * 있으면 칸을 나눠 그 계획을 보인다.
                       */
                      const mergedHolidays = new Set(
                        week.filter(
                          (date) =>
                            (restDayOf(group, date) || isPastPlanningDate(date, today)) &&
                            shiftRows.every(
                              (shiftRow) =>
                                cellRowsOf(group, date, shiftRow.id).length === 0 &&
                                cellContextOf(group, date, shiftRow.id).length === 0,
                            ),
                        ),
                      );
                      return (
                        <tbody key={group} className="erp-wo-week-line">
                          {shiftRows.map((shiftRow, index) => (
                            <tr key={shiftRow.id}>
                              {index === 0 && (
                                <th
                                  scope="rowgroup"
                                  rowSpan={shiftRows.length}
                                  className="erp-wo-week-line-name"
                                >
                                  {/* 생산 라인 칸은 이름만(사용자 지시 2026-12-03). */}
                                  <span title={lineName(group, false)}>
                                    {lineName(group, false)}
                                  </span>
                                </th>
                              )}
                              <th scope="row" className="erp-wo-week-shift">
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
                                        <span className="erp-wo-holiday-day-label">휴일</span>
                                      )}
                                    </td>
                                  ) : null;
                                const cellRows = cellRowsOf(group, date, shiftRow.id);
                                const cellContext = cellContextOf(group, date, shiftRow.id);
                                const rest = restDayOf(group, date);
                                const pastEmpty =
                                  !rest &&
                                  isPastPlanningDate(date, today) &&
                                  cellRows.length === 0 &&
                                  cellContext.length === 0;
                                return (
                                  <td
                                    key={date}
                                    className={
                                      [
                                        rest ? 'erp-wo-holiday-day' : '',
                                        pastEmpty ? 'erp-wo-past-day' : '',
                                        dayClass(date) ?? '',
                                      ]
                                        .filter(Boolean)
                                        .join(' ') || undefined
                                    }
                                  >
                                    {/* 빈 휴일 칸에만 「휴일」 — 계획이 있으면 빗금만(칸 높이를 지킨다). */}
                                    {rest && cellRows.length === 0 && cellContext.length === 0 && (
                                      <span className="erp-wo-holiday-day-label">휴일</span>
                                    )}
                                    {slotAddButton(group, date, shiftRow.id, shiftRow.label)}
                                    {cellRows.map((row) => (
                                      <WeeklyPlanCard
                                        key={row.key}
                                        planNo={nameOf(row)}
                                        orderNo={rowIdentityOf?.(row).orderNo ?? orderNameOf?.(row)}
                                        itemCode={rowIdentityOf?.(row).itemCode}
                                        itemName={rowIdentityOf?.(row).itemName}
                                        showItem={!boardItem}
                                        quantity={formatQty(Number(row.draft.plannedQty) || 0)}
                                        unit={unitOf(row)}
                                        confirmed={row.confirmed}
                                        selected={!contextPlan && selected?.key === row.key}
                                        label={ui.selectPlan(nameOf(row))}
                                        controls={editorId}
                                        onSelect={() => toggle(row)}
                                      />
                                    ))}
                                    {cellContext.map((plan) => (
                                      <WeeklyPlanCard
                                        key={`context-${plan.productionPlanId}`}
                                        planNo={plan.planNo}
                                        orderNo={plan.orderNo}
                                        itemCode={plan.itemCode}
                                        itemName={plan.itemName}
                                        showItem={!boardItem}
                                        quantity={formatQty(plan.plannedQty)}
                                        unit={contextUnit(plan)}
                                        confirmed={!!plan.confirmedAt}
                                        other
                                        selected={
                                          contextPlan?.productionPlanId === plan.productionPlanId
                                        }
                                        label={`${plan.planNo} 상세 확인`}
                                        controls={editorId}
                                        onSelect={() => pickContext(plan)}
                                      />
                                    ))}
                                  </td>
                                );
                              })}
                              {/* 주 합계 — 이 줄(라인 · 교대)의 이 화면 계획 합(사용자 결정 2026-12-02). */}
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
                    {/*
                     * 일 합계 — 이 화면 계획의 날짜별 생산량 합(사용자 지시 2026-12-02 「일자별 합계 수량을 표에」). 단위가 하나일 때만.
                     */}
                    {dayTotalUnit !== undefined && groups.length > 0 && (
                      <tfoot>
                        <tr>
                          <th scope="row" colSpan={2}>
                            일 합계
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
          {/* 판 아래 합계는 수량 칸 줄이 없는 화면(여러 ERP W/O 편성)에서만 — 한 ERP W/O 는 위 수량 칸과 표의 일 합계로 본다. */}
          {hideTotals && !hideBoardTotal && (
            <p className="erp-wo-plan-total">
              {t.total(formatQty(total), formatQty(orderQty), uomLabel)}
            </p>
          )}
        </section>
        {/*
         * 상세(고칠 수 없는 계획)는 제목 줄을 주간 편성 판 제목 줄과 같은 높이로 두고 바로 아래에 표를 붙여, 표 윗선이 판의 제목
         * 구분선과 같은 높이에 온다(사용자 지시 2026-12-02). 계획번호는 표 첫 줄, 「다른 ERP W/O」 · 상태 칩은 제목 줄 오른쪽.
         */}
        <section
          className={`pane erp-wo-plan-editor${contextPlan || selected?.confirmed ? ' is-detail' : ''}`}
          id={editorId}
          aria-label={editorTitle}
        >
          <div className="erp-wo-plan-editor-heading">
            <h2 className="section-title">{editorTitle}</h2>
            {contextPlan ? (
              <span className="erp-wo-plan-editor-badges">
                <span className="field-note">다른 W/O</span>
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
                label={`${contextPlan.planNo} 상세`}
                rows={[
                  [t.columns.planNo, contextPlan.planNo],
                  ['ERP W/O', contextPlan.orderNo],
                  ['품목 코드', contextPlan.itemCode],
                  ['품목명', contextPlan.itemName],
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
              {/* ERP W/O 하나를 편성할 때는 화면 머리에 같은 값이 있어 식별 정보를 되풀이하지 않는다. */}
              {hideEditorIdentity ? null : orderContextOf ? (
                orderContextOf(selected)
              ) : rowIdentityOf ? (
                <dl className="erp-wo-context-plan-facts">
                  {[
                    ['ERP W/O', rowIdentityOf(selected).orderNo],
                    ['품목 코드', rowIdentityOf(selected).itemCode],
                    ['품목명', rowIdentityOf(selected).itemName],
                  ].map(([label, value]) => (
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
                /* 확정 계획은 고칠 수 없어 입력 칸 대신 값을 표로 보인다(사용자 지시 2026-12-02 「확정 내용은 표로」). */
                <PlanFactsTable
                  label={`${selected.planNo ?? nameOf(selected)} 상세`}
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
                  {/* 입력 순서는 계획일 → 생산량 → 생산 라인. 근무일 안내는 계획일 바로 아래에 둔다. */}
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
                          근무일 정보를 조회하지 못했습니다. 날짜 입력은 유지됩니다.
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
                    <TextField
                      containerClassName="erp-wo-plan-quantity-field"
                      size="md"
                      label={t.columns.plannedQty}
                      required
                      aria-label={t.fieldLabel(nameOf(selected), t.columns.plannedQty)}
                      inputMode="decimal"
                      trailingIcon={<span className="erp-wo-unit-suffix">{unitOf(selected)}</span>}
                      value={selected.draft.plannedQty}
                      error={errorText(selected.errors, 'plannedQty')}
                      disabled={editDisabled}
                      onChange={(event) => onChange(selected.key, 'plannedQty', event.target.value)}
                    />
                    <div className="field-cell">
                      <label className="field-label" htmlFor={lineSelectId}>
                        {t.columns.line}
                      </label>
                      {/*
                       * 찾기 창 대신 검색이 되는 펼침 선택칸(사용자 지시 · #360) — 선택지는 종전 찾기 창과 같은 조회
                       * (공장의 생산 라인 · 검색어 · 쪽), 보내는 값은 라인 번호 그대로. 맨 앞 「미지정」은 종전 지우기 단추 자리.
                       */}
                      <PagedSelect
                        id={lineSelectId}
                        size="md"
                        aria-label={
                          selected.planNo
                            ? t.fieldLabel(selected.planNo, t.columns.line)
                            : t.columns.line
                        }
                        placeholder={`${josa(t.columns.line, '을/를')} 선택하세요`}
                        queryKey={['production-order', 'plan-line-select', plantId]}
                        fetchPage={async (query, page) => {
                          if (lineSource === null) return { options: [], total: 0 };
                          const found = await lineSource.search(query, page, '');
                          return {
                            options: found.items.map((line) => ({
                              value: String(line.id),
                              label: line.name,
                            })),
                            total: found.total,
                          };
                        }}
                        leadingOptions={[{ value: '', label: ui.unassigned }]}
                        value={
                          selected.draft.plannedLineId === '' ? null : selected.draft.plannedLineId
                        }
                        selectedOption={
                          selected.draft.plannedLineId === ''
                            ? null
                            : {
                                value: selected.draft.plannedLineId,
                                label: lineName(selected.draft.plannedLineId, false),
                              }
                        }
                        disabled={editDisabled || lineSource === null}
                        invalid={errorText(selected.errors, 'plannedLineId') !== undefined}
                        onChange={(value) => {
                          onChange(selected.key, 'plannedLineId', value);
                          /* 라인을 비우면 교대도 비우고, 라인을 처음 고르면 첫 교대를 채운다. */
                          if (value === '') onChange(selected.key, 'plannedShiftId', '');
                          else if (selected.draft.plannedShiftId === '') {
                            const first = firstShiftId(planShifts.shiftsOf(plantOf(selected)));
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
                        placeholder={`${josa(t.columns.shift, '을/를')} 선택하세요`}
                        options={shiftOptions(planShifts.shiftsOf(plantOf(selected)))}
                        value={
                          selected.draft.plannedShiftId === ''
                            ? null
                            : selected.draft.plannedShiftId
                        }
                        disabled={editDisabled || selected.draft.plannedLineId === ''}
                        invalid={
                          errorText(selected.errors, 'plannedShiftId') !== undefined ||
                          slotConflictOf?.(selected) !== undefined
                        }
                        onChange={(value) => onChange(selected.key, 'plannedShiftId', value)}
                      />
                      {slotConflictOf?.(selected) !== undefined && (
                        <p className="erp-wo-planning-day-notice is-taken" role="alert">
                          {slotConflictOf(selected)}
                        </p>
                      )}
                    </div>
                  </div>
                </>
              )}
              {!selected.confirmed && (
                <div className="erp-wo-plan-editor-actions">
                  {onSplit && (
                    <Button
                      size="md"
                      variant="outlined"
                      disabled={editDisabled || selected.isPending}
                      onClick={() => setSplitOpen(true)}
                    >
                      계획 분할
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
          cycle={distributionCycle}
          blockedReason={addBlockedReason}
          orderIds={currentOrderIds}
          onClose={() => setSlotPick(null)}
          onAdd={(qty) => {
            beforeAdded.current = new Set(rows.map((row) => row.key));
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
