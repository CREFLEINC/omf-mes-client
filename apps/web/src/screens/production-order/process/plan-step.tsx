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
import { AlertBanner, Button, Chip, DatePicker, TextField, type Column } from '@crefle/web-ui';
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
import { firstShiftId, shiftOptions, usePlanShifts } from './plan-shifts';
import type { CycleOperation, ScheduledDraft, StandardCycle } from './segmented-distribution-model';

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
/** 주간 편성 기본 열 폭(px) — 보이는 날 수도 이 폭으로 센다. */
const WEEK_LINE_COL = 136;
const WEEK_SHIFT_COL = 88;
const WEEK_DAY_COL = 104;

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
  const boardRef = useRef<HTMLElement>(null);
  const [boardWidth, setBoardWidth] = useState(0);
  useEffect(() => {
    if (!boardRef.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      if (entries[0]) setBoardWidth(entries[0].contentRect.width);
    });
    observer.observe(boardRef.current);
    return () => observer.disconnect();
  }, []);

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
  /* 고른 계획을 다시 눌러 풀었다 — 값은 그때 보던 주(계획일). 첫 계획을 저절로 다시 고르지 않는다. */
  const [clearedWeekOf, setClearedWeekOf] = useState<string | null>(null);
  const [selectAdded, setSelectAdded] = useState(false);
  const beforeAdded = useRef<ReadonlySet<string> | null>(null);
  const previousAddRequest = useRef(addRequest);
  const [anchor, setAnchor] = useState<string | null>(null);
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
   * 주간 편성에 보이는 날 — 그 주 월요일부터 표 폭에 들어가는 만큼(사용자 지시 2026-12-02 「날짜를 최대한 많이」). 날짜 칸
   * 104px · 생산 라인 136px · 교대 88px 기본 폭으로 센다. 재기 전(시험 환경 포함)에는 7일, 아무리 좁아도 3일.
   */
  const dayCount =
    boardWidth > 0
      ? Math.min(
          42,
          Math.max(3, Math.floor((boardWidth - WEEK_LINE_COL - WEEK_SHIFT_COL - 2) / WEEK_DAY_COL)),
        )
      : 7;
  const weekStart = planWeek(
    anchor ?? (selected?.draft.planDate || clearedWeekOf || plantToday()),
  )[0];
  const week =
    weekStart === undefined
      ? []
      : Array.from({ length: dayCount }, (_, index) => shiftPlanDate(weekStart, index));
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
  const groups = [
    ...new Set([
      ...rows.map((row) => row.draft.plannedLineId),
      ...contextRows.map((row) => (row.plannedLineId === null ? '' : String(row.plannedLineId))),
    ]),
  ];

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
  }, [view]);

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

  const quantities = planQuantities(orderQty, confirmedQty, rows);
  const total = quantities.confirmed + quantities.draft;
  const draftQty = quantities.draft;
  const remaining = quantities.remaining;
  /* 막대에서 차지하는 폭 — 계획 합계가 ERP W/O 수량을 넘으면 합계를 전체로 본다. */
  const share = (qty: number | null | undefined) => {
    const whole = Math.max(orderQty, total);
    return whole > 0 ? `${String(((qty ?? 0) / whole) * 100)}%` : '0%';
  };
  const displayQty = (qty: number | null | undefined) =>
    qty == null ? '—' : `${formatQty(qty)} ${uomLabel}`;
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
    {
      key: 'planNo',
      header: t.columns.planNo,
      render: (row) => (
        <span className="erp-wo-complete-value" title={row.planNo ?? undefined}>
          {row.planNo}
        </span>
      ),
    },
    {
      key: 'planDate',
      header: t.columns.planDate,
      width: '7rem',
      render: (row) => row.draft.planDate,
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
          {
            key: 'cycleTime',
            header: '예상 소요시간',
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
        ]
      : []),
    {
      key: 'line',
      header: t.columns.line,
      render: (row) => (
        <span className="erp-wo-complete-value" title={lineName(row.draft.plannedLineId)}>
          {lineName(row.draft.plannedLineId)}
        </span>
      ),
    },
    {
      key: 'shift',
      header: t.columns.shift,
      render: (row) => (
        <span className="nowrap-cell">{planShifts.shiftName(row.draft.plannedShiftId)}</span>
      ),
    },
    {
      key: 'status',
      header: t.columns.status,
      width: '6rem',
      render: (row) => (
        <Chip variant="status" size="sm" status={row.confirmed ? 'success' : 'idle'}>
          {row.confirmed ? statusNameOf(row.statusCode) : unconfirmedLabel}
        </Chip>
      ),
    },
  ];

  /* 오늘 열은 옅게 칠하고 주말(토 · 일) 열은 흐리게 한다(시안 A). */
  const today = plantToday();
  /* 요일 번호 — 월요일 0 · 일요일 6(`ui.weekdays` 순서). */
  const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const dayClass = (date: string): string | undefined =>
    date === today ? 'is-today' : weekdayOf(date) >= 5 ? 'is-weekend' : undefined;
  const outsideWeek = rows.filter((row) => !week.includes(row.draft.planDate));
  const editDisabled = disabled || selected?.confirmed === true;
  /* 고칠 수 없는 계획(다른 ERP W/O · 확정)에는 「편집」이라고 쓰지 않는다. */
  const editorTitle = contextPlan || selected?.confirmed ? '생산계획 상세' : ui.editor;

  const pastDraft = disabled
    ? undefined
    : rows.find(
        (row) =>
          isPastPlanningDate(row.draft.planDate) &&
          (!row.confirmed ||
            (row.productionPlanId !== null && pastConfirmedPlanIds.includes(row.productionPlanId))),
      );
  return (
    <section className="erp-wo-plan-workspace" aria-label={t.heading}>
      {!hideTotals && (
        /*
         * 수량 넷을 막대 하나로 보인다(시안 A · 사용자 결정 2026-11-27) — 확정 · 미확정이 ERP W/O 수량을 얼마나 채웠는지가
         * 먼저 보이고, 남은 미계획 수량은 경고 색이다. 변경 이력은 같은 줄 오른쪽 끝(사용자 지시 2026-12-02).
         */
        <div className="erp-wo-plan-progress-row">
          <div className="erp-wo-plan-progress">
            <div className="erp-wo-plan-progress-track" aria-hidden="true">
              <span data-kind="confirmed" style={{ width: share(quantities.confirmed) }} />
              <span data-kind="draft" style={{ width: share(draftQty) }} />
            </div>
            <dl className="erp-wo-plan-progress-legend">
              {(
                [
                  ['confirmed', ui.confirmedQty, quantities.confirmed],
                  ['draft', ui.draftQty, draftQty],
                  /* 넘치면 「미계획 0」 대신 넘친 수량을 숫자로 보인다 — 문장 경고는 아래 줄 한 곳에만 둔다. */
                  quantities.excess > 0
                    ? (['excess', ui.excessQty, quantities.excess] as const)
                    : (['remaining', ui.remainingQty, remaining] as const),
                  ['order', ui.orderQty, orderQty],
                ] as const
              ).map(([kind, label, qty]) => (
                <div
                  key={kind}
                  data-kind={kind}
                  data-attention={kind === 'remaining' && (qty ?? 0) > 0 ? 'true' : undefined}
                  data-error={kind === 'excess' ? 'true' : undefined}
                >
                  <dt>{label}</dt>
                  <dd>{displayQty(qty)}</dd>
                </div>
              ))}
            </dl>
          </div>
          {progressAction && <div className="erp-wo-plan-progress-action">{progressAction}</div>}
        </div>
      )}
      {!hideTools && (
        <PlanCreationTools
          viewControl={
            !viewMode ? (
              <PlanViewSwitch value={view} onChange={setView} layoutToolsId={layoutToolsId} />
            ) : undefined
          }
          context={
            hideTotals &&
            distributionCycle !== undefined && (
              <CycleTimeSummary cycle={distributionCycle} unit={uomLabel} />
            )
          }
          disabled={disabled}
          addDisabled={addDisabled || (!hideTotals && remaining <= 0)}
          onAdd={() => {
            beforeAdded.current = new Set(rows.map((row) => row.key));
            onAdd();
            setSelectAdded(true);
          }}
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
                existing={rows.map((row) => ({ ...row.draft, owner: 'single' }))}
                disabled={disabled}
                onDirtyChange={onDistributionDirtyChange}
                onApply={(drafts) => onAppend(drafts)}
              />
            ))}
        </PlanCreationTools>
      )}
      {pastDraft && (
        <AlertBanner
          variant="warning"
          title={
            pastDraft.confirmed
              ? '확정된 미배포 계획의 계획일이 지났습니다. 계획 담당자에게 일정 변경을 요청하세요.'
              : pastPlanningDateMessage()
          }
          action={
            <Button variant="outlined" onClick={() => choose(pastDraft)}>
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
      {hideTools && !viewMode && (
        <PlanViewSwitch value={view} onChange={setView} layoutToolsId={layoutToolsId} />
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
          ref={boardRef}
          aria-label={view === 'week' ? ui.week : ui.grid}
        >
          {/* 주간 편성은 제목 오른쪽에 보는 주를 두고, 같은 줄 끝에 주 넘김 단추를 둔다(사용자 지시 2026-11-27). */}
          {view === 'week' ? (
            <div className="erp-wo-week-heading">
              <h2 className="section-title erp-wo-plan-board-title">{ui.weekHeading}</h2>
              {/* 보는 주 — 시작일과 끝일을 굵게 쓰고 「~」로 잇는다(사용자 지시 2026-11-27). */}
              <span className="erp-wo-week-range">
                <strong>{week[0]}</strong>
                <span aria-hidden="true">~</span>
                <span className="visually-hidden">부터</span>
                <strong>{week.at(-1)}</strong>
              </span>
              <div className="erp-wo-week-actions">
                <Button
                  size="sm"
                  variant="outlined"
                  aria-pressed={showAll}
                  disabled={plantId === null}
                  onClick={() => {
                    setShowAll((value) => !value);
                    setContextSelection(null);
                  }}
                >
                  전체 편성 보기
                </Button>

                <Button
                  size="sm"
                  variant="outlined"
                  aria-label={ui.previousWeek}
                  onClick={() => {
                    setAnchor(shiftPlanDate(week[0] ?? plantToday(), -7));
                    setContextSelection(null);
                  }}
                >
                  ‹
                </Button>
                <Button
                  size="sm"
                  variant="outlined"
                  aria-label={ui.nextWeek}
                  onClick={() => {
                    setAnchor(shiftPlanDate(week[0] ?? plantToday(), 7));
                    setContextSelection(null);
                  }}
                >
                  ›
                </Button>
              </div>
            </div>
          ) : (
            <h2 className="section-title erp-wo-plan-board-title">{ui.gridHeading}</h2>
          )}
          {view === 'week' && boardItem && (
            <p className="erp-wo-week-item">
              <span>{boardItem.code}</span>
              <span>{boardItem.name}</span>
            </p>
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
              <div
                className="erp-wo-week-legend"
                aria-label="편성 범례"
                data-visible={showAll}
                aria-hidden={!showAll}
              >
                <span>현재 편성</span>
                <span className="is-other">다른 ERP W/O</span>
              </div>
              <div ref={weekScrollRef} className="erp-wo-week-scroll">
                <AdjustableNativeTable
                  storageKey="omf-mes:work-planning:week-columns:v7"
                  className="erp-wo-week-table"
                  /*
                   * 날짜 칸은 수량 카드 하나(「1,000 EA」)가 들어가는 104px — 창을 꽉 채우지 않는다(사용자 지시 2026-12-02 「날짜
                   * 한 칸 컬럼도 컴팩트하게」). 더 넓게 보려면 열 경계를 끈다.
                   */
                  fill={false}
                  widths={[WEEK_LINE_COL, WEEK_SHIFT_COL, ...week.map(() => WEEK_DAY_COL)]}
                  labels={[
                    t.columns.line,
                    t.columns.shift,
                    ...week.map((date) => (
                      <span key={date} className={dayClass(date)}>
                        {date.slice(5)}
                        <span>
                          {ui.weekdays[weekdayOf(date)]}
                          {date === today ? ' (오늘)' : ''}
                        </span>
                      </span>
                    )),
                  ]}
                >
                  {groups.map((group) => {
                    const shiftRows = shiftRowsOf(group);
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
                                <span title={lineName(group)}>{lineName(group)}</span>
                              </th>
                            )}
                            <th scope="row" className="erp-wo-week-shift">
                              <span>{shiftRow.label}</span>
                              {shiftRow.time && <small>{shiftRow.time}</small>}
                            </th>
                            {week.map((date) => (
                              <td
                                key={date}
                                className={
                                  [
                                    dayOfGroup(group, date)?.statusCode === 'HOLIDAY'
                                      ? 'erp-wo-holiday-day'
                                      : '',
                                    dayClass(date) ?? '',
                                  ]
                                    .join(' ')
                                    .trim() || undefined
                                }
                              >
                                {dayOfGroup(group, date)?.statusCode === 'HOLIDAY' && (
                                  <span className="erp-wo-holiday-day-label">휴일</span>
                                )}
                                {rows
                                  .filter(
                                    (row) =>
                                      row.draft.plannedLineId === group &&
                                      row.draft.planDate === date &&
                                      row.draft.plannedShiftId === shiftRow.id,
                                  )
                                  .map((row) => (
                                    <WeeklyPlanCard
                                      key={row.key}
                                      planNo={nameOf(row)}
                                      orderNo={rowIdentityOf?.(row).orderNo ?? orderNameOf?.(row)}
                                      itemCode={rowIdentityOf?.(row).itemCode}
                                      itemName={rowIdentityOf?.(row).itemName}
                                      showItem={!boardItem}
                                      quantity={`${formatQty(Number(row.draft.plannedQty) || 0)} ${unitOf(row)}`}
                                      confirmed={row.confirmed}
                                      selected={!contextPlan && selected?.key === row.key}
                                      label={ui.selectPlan(nameOf(row))}
                                      controls={editorId}
                                      onSelect={() => toggle(row)}
                                    />
                                  ))}
                                {contextRows
                                  .filter(
                                    (plan) =>
                                      (plan.plannedLineId === null
                                        ? ''
                                        : String(plan.plannedLineId)) === group &&
                                      plan.planDate === date &&
                                      (plan.plannedShiftId === null
                                        ? ''
                                        : String(plan.plannedShiftId)) === shiftRow.id,
                                  )
                                  .map((plan) => (
                                    <WeeklyPlanCard
                                      key={`context-${plan.productionPlanId}`}
                                      planNo={plan.planNo}
                                      orderNo={plan.orderNo}
                                      itemCode={plan.itemCode}
                                      itemName={plan.itemName}
                                      showItem={!boardItem}
                                      quantity={`${formatQty(plan.plannedQty)} ${contextUnit(plan)}`}
                                      confirmed={!!plan.confirmedAt}
                                      other
                                      selected={
                                        contextPlan?.productionPlanId === plan.productionPlanId
                                      }
                                      label={`${plan.planNo} 상세 확인`}
                                      controls={editorId}
                                      onSelect={() => {
                                        if (
                                          contextPlan?.productionPlanId === plan.productionPlanId
                                        ) {
                                          unpick();
                                          return;
                                        }
                                        setContextSelection(plan.productionPlanId);
                                        requestAnimationFrame(revealEditor);
                                      }}
                                    />
                                  ))}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    );
                  })}
                </AdjustableNativeTable>
              </div>
              {rows.length === 0 && contextRows.length === 0 && !context.isFetching && (
                <MissingNotice title={t.empty} />
              )}
              {outsideWeek.length > 0 && (
                <div className="erp-wo-plan-outside">
                  <span>{ui.outsideWeek}</span>
                  {outsideWeek.map((row) => (
                    <Button
                      key={row.key}
                      size="sm"
                      variant="text"
                      onClick={() => {
                        choose(row);
                        setAnchor(row.draft.planDate);
                      }}
                    >
                      {row.planNo ??
                        `${row.draft.planDate} / ${formatQty(Number(row.draft.plannedQty) || 0)} ${unitOf(row)}`}
                    </Button>
                  ))}
                </div>
              )}
            </>
          )}
          {!hideBoardTotal && (
            <p className="erp-wo-plan-total">
              {t.total(formatQty(total), formatQty(orderQty), uomLabel)}
            </p>
          )}
        </section>
        <section className="pane erp-wo-plan-editor" id={editorId} aria-label={editorTitle}>
          <div className="erp-wo-plan-editor-heading">
            <h2 className="section-title">{editorTitle}</h2>
            {!contextPlan && selected !== undefined && (
              <Chip size="sm" variant="status" status={selected.confirmed ? 'success' : 'idle'}>
                {selected.confirmed ? statusNameOf(selected.statusCode) : unconfirmedLabel}
              </Chip>
            )}
          </div>
          {contextPlan ? (
            <>
              <div className="erp-wo-plan-editor-title">
                <span>{contextPlan.planNo}</span>
                <Chip
                  size="sm"
                  variant="status"
                  status={contextPlan.confirmedAt ? 'success' : 'idle'}
                >
                  {contextPlan.confirmedAt ? statusNameOf(contextPlan.statusCode) : ui.unconfirmed}
                </Chip>
                <span className="field-note">다른 ERP W/O</span>
              </div>
              <dl className="erp-wo-context-plan-facts">
                {[
                  ['ERP W/O', contextPlan.orderNo],
                  ['품목 코드', contextPlan.itemCode],
                  ['품목명', contextPlan.itemName],
                  ['계획일', contextPlan.planDate],
                  [
                    '생산 라인',
                    lineName(
                      contextPlan.plannedLineId === null ? '' : String(contextPlan.plannedLineId),
                    ),
                  ],
                  [
                    t.columns.shift,
                    planShifts.shiftName(
                      contextPlan.plannedShiftId === null ? '' : String(contextPlan.plannedShiftId),
                    ),
                  ],
                  ['생산량', `${formatQty(contextPlan.plannedQty)} ${contextUnit(contextPlan)}`],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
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
                /* 확정 계획은 고칠 수 없어 입력 칸 대신 값 목록으로 보인다(사용자 결정 2026-11-27). */
                <>
                  <dl className="erp-wo-plan-facts">
                    {[
                      ...(selected.planNo ? [[t.columns.planNo, selected.planNo]] : []),
                      [t.columns.planDate, selected.draft.planDate],
                      [
                        t.columns.plannedQty,
                        `${formatQty(Number(selected.draft.plannedQty) || 0)} ${unitOf(selected)}`,
                      ],
                      [t.columns.line, lineName(selected.draft.plannedLineId)],
                      [t.columns.shift, planShifts.shiftName(selected.draft.plannedShiftId)],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt>{label}</dt>
                        <dd>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                <>
                  {selected.planNo && (
                    <div className="erp-wo-plan-editor-title">
                      <span className="mono-cell">{selected.planNo}</span>
                    </div>
                  )}
                  {/* 입력 순서는 계획일 → 생산량 → 생산 라인. 근무일 안내는 계획일 바로 아래에 둔다. */}
                  <div className="erp-wo-plan-edit-fields">
                    <div className="field-cell">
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
    </section>
  );
};
