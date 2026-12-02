/**
 * 자동 분배 팝업 — 교대 달력 안(사용자 결정 2026-12-02 「C안」, 시안 https://claude.ai/artifact/MwTz1KCazgvpQkY4KfZxb1).
 * 한 화면에서 조건을 고치면 교대 달력이 바로 다시 계산된다(단계 · [분배 미리보기] 없음). 칸마다 분배 수량과 최대 생산 가능
 * 수량을 보이고, 칸에서 수량을 고친다. 분배 수량이 미계획 수량을 넘으면 라인별 수량을 더한 식으로 까닭을 보인다.
 *
 * 점심 · 휴식 · 금형 교체 · 퍼징 시간은 서버에 칸이 생기면 최대 수량에서 뺀다(서버 요청 2026-12-02, 퍼징은 생산 전환
 * 시점에만 — 사용자 지시). 그 전까지 최대 수량은 교대 시간 ÷ 표준 C/T 다.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { formatQty } from './process-model';
import {
  useDistributionCalendar,
  type DistributionCalendarTarget,
} from './distribution-calendar-query';
import { DistributionPeriodPicker } from './distribution-period-picker';
import { Select } from '../../../patterns/select';
import { DistributionHelp } from './distribution-help';
import { DistributionLinePicker } from './distribution-line-picker';
import {
  DistributionConditionTable,
  shiftChoices,
  type CycleInfo,
} from './distribution-condition-table';
import {
  DistributionCalendar,
  cellKey,
  type CalendarEntry,
  type CalendarLine,
} from './distribution-calendar';
import { WHOLE_DAY, lineDayKey, useTakenLineSlots, type TakenLineShifts } from './line-day-plans';
import { firstShiftId, usePlanShifts, type PlanShift } from './plan-shifts';
import { plantToday } from '../../../patterns/plant-time';
import { shortenDatesIn } from '../../../patterns/date-display';
import { recommendedPlanDate } from './manual-plan-defaults';
import { shiftPlanDate } from './plan-view-model';
import { limitLabel, overLimits, segmentQuantity, shortageMessage } from './distribution-summary';
import {
  ALL_SHIFTS,
  baseCycle,
  cycleFromMold,
  distributionCells,
  previewSegments,
  segmentDates,
  segmentReady,
  segmentShifts,
  type CalendarDay,
  type DistributionSegment,
  type DistributionTarget,
  type LineContext,
  type OwnedDraft,
  type PreviewContext,
  type SegmentPreview,
} from './segmented-distribution-model';
import './distribution-calendar.css';

/** 화면이 가진 계획 하나. */
export interface ExistingDraft extends OwnedDraft {
  /**
   * 저장 전 · 확정 전 줄의 행 열쇠. 지난 분배안 적용이 넣은 칸의 줄이면, 다시 열 때 그 분배의 몫으로 보이고 다시 적용하면
   * 이 줄을 고친다. 저장된 줄에는 주지 않는다(서버 삭제 없이 바꿀 수 없다).
   */
  draftKey?: string;
}

/** 다시 적용할 때 지난 분배로 넣은 줄을 고치는 법 — 같은 칸은 수량만 바꾸고, 이번 분배에 없는 칸은 뺀다. */
export interface DistributionReplace {
  update: {
    key: string;
    owner: string;
    plannedQty: string;
    planDateSourceCode?: 'SYSTEM' | 'USER';
  }[];
  remove: { key: string; owner: string }[];
}

export interface DistributionControlsProps {
  orders: readonly DistributionTarget[];
  /**
   * 화면이 편집 중인 ERP W/O 의 번호. 그 계획은 `existing` 으로 보므로, 라인의 하루가 비었는지 서버에 물을 때 뺀다
   * (`line-day-plans.ts`).
   */
  orderIds?: readonly number[];
  existing: readonly ExistingDraft[];
  disabled: boolean;
  /** `drafts` 는 새로 넣을 칸만. 지난 분배를 다시 적용하면 `replace` 로 그 줄을 고치거나 뺀다. */
  onApply: (drafts: OwnedDraft[], replace: DistributionReplace) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const NO_REPLACE: DistributionReplace = { update: [], remove: [] };

const NO_TAKEN: TakenLineShifts = new Map();

const resultKey = (
  row: Pick<OwnedDraft, 'owner' | 'planDate' | 'plannedLineId' | 'plannedShiftId'>,
) => `${row.owner}:${row.planDate}:${row.plannedLineId}:${row.plannedShiftId}`;

const shiftTime = (shift: PlanShift) =>
  `${shift.startTime.slice(0, 5)}~${shift.endTime.slice(0, 5)}`;

const sum = (values: readonly number[]) => Number(values.reduce((a, b) => a + b, 0).toFixed(6));

const NO_ORDER_IDS: readonly number[] = [];

export const DistributionControls = ({
  orders: givenOrders,
  orderIds = NO_ORDER_IDS,
  existing: givenExisting,
  disabled,
  onApply,
  onDirtyChange,
}: DistributionControlsProps) => {
  const id = useId();
  /*
   * 분배안 적용 뒤 다시 열면 지난 분배를 그대로 보인다(사용자 지시 2026-12-02). 지난 적용이 넣은 칸(열쇠 → 수량)에 아직 저장 전
   * 줄이 남아 있으면, 그 줄은 「이미 있는 계획」이 아니라 이 분배의 몫으로 보고 수량을 미계획 수량에 되돌린다 — 같은 조건 · 같은
   * 칸 수량으로 미리보기를 다시 세고, 다시 적용하면 그 줄을 고친다.
   */
  const [lastApplied, setLastApplied] = useState<Record<string, string>>({});
  const reopened = givenExisting.filter(
    (row) => row.draftKey !== undefined && lastApplied[resultKey(row)] !== undefined,
  );
  const existing = reopened.length
    ? givenExisting.filter((row) => !reopened.includes(row))
    : givenExisting;
  const orders = reopened.length
    ? givenOrders.map((order) => {
        const back = sum(
          reopened
            .filter((row) => row.owner === order.id)
            .map((row) => Number(row.plannedQty) || 0),
        );
        return back === 0
          ? order
          : {
              ...order,
              pending: Number((order.pending + back).toFixed(6)),
              ...(order.availableQty === undefined
                ? {}
                : { availableQty: Number((order.availableQty + back).toFixed(6)) }),
            };
      })
    : givenOrders;
  const planShifts = usePlanShifts();
  const shiftsOfOwner = (owner: string) =>
    planShifts.shiftsOf(orders.find((order) => order.id === owner)?.plantId);
  const shiftTargets = orders.map((order) => {
    const shifts = planShifts.shiftsOf(order.plantId);
    return shifts === undefined ? order : { ...order, shifts };
  });
  const targetOf = (owner: string) => shiftTargets.find((order) => order.id === owner);
  const sequence = useRef(0);
  const lock = useRef(false);
  const [open, setOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [activeOwner, setActiveOwner] = useState('');
  const [rows, setRows] = useState<DistributionSegment[]>([]);
  const baseline = useRef<DistributionSegment[]>([]);
  /* 조건 초기화가 돌아갈 칸 수량 · 지난 적용 때의 칸 수량(다시 열 때 편성 표에서 고친 값만 덧씌운다). */
  const baselineOverrides = useRef<Record<string, string>>({});
  const appliedOverrides = useRef<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  /* 칸에서 고친 수량 — 열쇠는 ERP W/O · 날 · 라인 · 교대. 조건을 바꾸면 비운다(칸이 달라진다). */
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [commonStart, setCommonStart] = useState(plantToday());
  const [commonEnd, setCommonEnd] = useState(shiftPlanDate(plantToday(), 6));
  const [commonLine, setCommonLine] = useState('');
  const [commonPeriodChanged, setCommonPeriodChanged] = useState(false);
  const [commonHoliday, setCommonHoliday] = useState('');
  /* 일괄 변경의 교대(사용자 지시 2026-12-02) — 빈 값은 「변경하지 않음」. */
  const [commonShift, setCommonShift] = useState('');
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  /** 처음 고를 교대 — 교대가 둘이면 주야간 모두(사용자 지시 2026-12-02 「기본은 주야간 모두」). */
  const defaultShift = (owner: string) => {
    const shifts = shiftsOfOwner(owner);
    return shifts !== undefined && shifts.length > 1 ? ALL_SHIFTS : firstShiftId(shifts);
  };
  const createRow = (owner: string, quantity = ''): DistributionSegment => {
    const target = orders.find((order) => order.id === owner);
    const start = recommendedPlanDate(target?.startDate, plantToday());
    const previousLine = [...existing].reverse().find((row) => row.owner === owner)?.plannedLineId;
    const preferredLine = target?.lineId || previousLine;
    const lines = target?.lines ?? [];
    return {
      id: `${id}-${++sequence.current}`,
      owner,
      start,
      end: shiftPlanDate(start, 6),
      lineId: lines.some((line) => String(line.id) === preferredLine)
        ? preferredLine!
        : lines.length === 1
          ? String(lines[0]!.id)
          : '',
      shiftId: defaultShift(owner),
      mode: 'equal',
      includeHolidays: false,
      quantity,
      daily: {},
    };
  };

  /* 교대 목록이 조건보다 늦게 오면 빈 교대를 기본값으로 채운다(편집으로 치지 않는다). */
  const shiftsReady = planShifts.isPending ? 'pending' : 'ready';
  useEffect(() => {
    if (shiftsReady !== 'ready') return;
    const fill = (list: DistributionSegment[]) =>
      list.some((row) => row.shiftId === '' && defaultShift(row.owner) !== '')
        ? list.map((row) =>
            row.shiftId === '' ? { ...row, shiftId: defaultShift(row.owner) } : row,
          )
        : list;
    baseline.current = fill(baseline.current);
    setRows((current) => fill(current));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 교대 목록이 처음 올 때 한 번
  }, [shiftsReady]);

  const focusedOrder =
    orders.find((order) => order.id === activeOwner) ??
    orders.find((order) => order.id === rows[0]?.owner) ??
    orders[0];
  const isSingle = orders.length === 1;
  const singleOrder = isSingle ? orders[0] : undefined;
  const canBulkEdit = rows.length > 1;
  const active = rows.filter((row) => !row.applied);
  const ready = active.filter((row) => segmentReady(targetOf(row.owner), row));
  const allReady = active.length > 0 && ready.length === active.length;

  /* 한 라인 · 한 날 · 한 교대에는 계획 하나 — 다른 ERP W/O 계획이 찬 칸과 그 품목(line-day-plans.ts). */
  const readyDates = ready.flatMap((row) => [row.start, row.end]).sort();
  const takenQuery = useTakenLineSlots(
    orders.flatMap((order) => (order.plantId ? [order.plantId] : [])),
    readyDates[0] ?? '',
    readyDates.at(-1) ?? '',
    orderIds,
    open && ready.length > 0,
  );
  const taken: TakenLineShifts = takenQuery.data?.taken ?? NO_TAKEN;
  const takenItems = takenQuery.data?.items;
  const takenCodes = takenQuery.data?.codes;
  const takenQuantities = takenQuery.data?.quantities;
  /*
   * 가동 시간(교대별 · 휴식 뺀 값) · 그 라인 기본 금형과 전환 시간 · 직전 계획 — 조건(라인 · 기간)마다. 다른 계획의 품목도 함께
   * 물어 앞 칸과 금형이 같은지 본다. 표준 C/T 는 교대별 값을 받으려고 보낼 뿐, 최대 수량은 화면이 (가동 − 전환) × 기준 수량 ÷
   * C/T 로 센다 — 기준 수량을 고쳐도 다시 묻지 않는다.
   */
  const calendarTargets: DistributionCalendarTarget[] = ready.flatMap((row) => {
    const order = targetOf(row.owner);
    if (!order?.plantId) return [];
    const base = baseCycle(order, 1);
    const others = new Set<number>();
    for (const [key, day] of takenItems ?? [])
      if (key.endsWith(`|${row.lineId}`)) for (const itemId of day.values()) others.add(itemId);
    const itemIds =
      order.itemId === undefined
        ? []
        : [order.itemId, ...[...others].filter((id) => id !== order.itemId)].slice(0, 20);
    return [
      {
        key: row.id,
        plantId: order.plantId,
        productionLineId: Number(row.lineId),
        from: row.start,
        to: row.end,
        ...(base === null
          ? {}
          : { capacity: { cycleTimeSec: base.seconds, decimalScale: order.decimalScale ?? 0 } }),
        ...(itemIds.length ? { itemIds } : {}),
      },
    ];
  });
  const plantsKnown = ready.every((row) => !!orders.find((item) => item.id === row.owner)?.plantId);
  const calendarQuery = useDistributionCalendar(
    open && (!plantsKnown || takenQuery.isSuccess) ? calendarTargets : [],
  );
  const calendarBySegment = new Map<string, CalendarDay[]>();
  const lineContexts = new Map<string, LineContext>();
  for (const [key, value] of calendarQuery.data ?? []) {
    calendarBySegment.set(key, value.days);
    if (value.line) lineContexts.set(key, value.line);
  }
  const context: PreviewContext = {
    lines: lineContexts,
    ...(takenItems ? { takenItems } : {}),
  };
  const dataPending =
    ready.length > 0 &&
    plantsKnown &&
    (takenQuery.isPending || (calendarTargets.length > 0 && calendarQuery.isPending));
  const dataFailed = calendarQuery.isError || takenQuery.isError;

  const overs = overLimits(orders, rows);
  let preview: SegmentPreview | undefined;
  let previewError = '';
  if (open && allReady && !overs.length && !dataPending && !dataFailed) {
    try {
      preview = previewSegments(
        shiftTargets,
        rows,
        existing,
        calendarBySegment,
        plantToday(),
        taken,
        context,
      );
    } catch (error) {
      previewError = error instanceof Error ? error.message : '분배 조건을 확인하세요.';
    }
  }

  /* 달력 칸 — 분배 결과가 있으면 채운 뒤의 판정(채운 칸 다음 칸은 전환을 빼지 않는다), 없으면 지금 계획만으로. */
  const cells =
    preview?.cells ??
    (ready.length > 0 && !dataPending
      ? distributionCells(shiftTargets, rows, existing, calendarBySegment, taken, context)
      : []);

  /* 칸 — 분배 결과 + (단건이면) 비어 있지만 넣을 수 있는 칸. 고친 수량을 덧씌운다. */
  const candidates: OwnedDraft[] = preview ? [...preview.drafts] : [];
  if (preview && singleOrder) {
    const placed = new Set(candidates.map(resultKey));
    for (const cell of cells) {
      if (cell.takenBy !== undefined || cell.holiday) continue;
      const draft = {
        owner: singleOrder.id,
        planDate: cell.date,
        plannedLineId: cell.lineId,
        plannedShiftId: cell.shiftId,
        plannedQty: '',
      };
      if (!placed.has(resultKey(draft))) candidates.push(draft);
    }
  }
  const edited = candidates.map((row) => ({
    ...row,
    plannedQty: overrides[resultKey(row)] ?? row.plannedQty,
  }));
  let finalDrafts: OwnedDraft[] = preview?.drafts ?? [];
  let resultError = '';
  if (preview && Object.keys(overrides).length) {
    const over = orders.find(
      (order) =>
        sum(
          edited.filter((row) => row.owner === order.id).map((row) => Number(row.plannedQty) || 0),
        ) > order.pending,
    );
    if (over) {
      const total = sum(
        edited.filter((row) => row.owner === over.id).map((row) => Number(row.plannedQty) || 0),
      );
      resultError = `분배 수량이 ${limitLabel(over)}보다 ${formatQty(Number((total - over.pending).toFixed(6)))} ${over.unit} 많습니다.`;
    } else {
      try {
        const grouped = new Map<string, DistributionSegment>();
        for (const row of edited) {
          const text = row.plannedQty.trim();
          if (text === '' || (/^\d+(?:\.\d+)?$/.test(text) && Number(text) === 0)) continue;
          const key = `${row.owner}:${row.plannedLineId}:${row.plannedShiftId}`;
          const group = grouped.get(key) ?? {
            id: key,
            owner: row.owner,
            start: row.planDate,
            end: row.planDate,
            lineId: row.plannedLineId,
            shiftId: row.plannedShiftId,
            mode: 'daily' as const,
            quantity: '0',
            daily: {},
          };
          group.start = group.start < row.planDate ? group.start : row.planDate;
          group.end = group.end > row.planDate ? group.end : row.planDate;
          group.daily[row.planDate] = row.plannedQty;
          grouped.set(key, group);
        }
        if (grouped.size === 0) throw new Error('분배할 수량을 입력해 주세요.');
        const reviewed = previewSegments(
          shiftTargets,
          [...grouped.values()],
          existing,
          undefined,
          plantToday(),
          taken,
        );
        const sources = new Map(
          preview.drafts.map((row) => [resultKey(row), row.planDateSourceCode]),
        );
        finalDrafts = reviewed.drafts.map((row) => ({
          ...row,
          planDateSourceCode:
            overrides[resultKey(row)] !== undefined
              ? ('USER' as const)
              : (sources.get(resultKey(row)) ?? 'USER'),
        }));
      } catch (error) {
        resultError = error instanceof Error ? error.message : '수량을 확인하세요.';
      }
    }
  }
  /* 최대 수량이 모자란 조건 — 라인마다 한 문장씩 이어 한 알림에(사용자 지시 2026-12-02 「어느 생산 라인인지」). */
  const shortages = preview?.shortages ?? [];

  /* 교대 달력 — 조건이 쓰는 라인마다 쓰는 교대 줄. */
  const calendarLines: CalendarLine[] = [];
  for (const row of ready) {
    const target = targetOf(row.owner)!;
    let line = calendarLines.find((item) => item.lineId === row.lineId);
    if (!line) {
      line = {
        lineId: row.lineId,
        lineName: target.lines.find((item) => String(item.id) === row.lineId)?.name ?? row.lineId,
        shifts: [],
      };
      calendarLines.push(line);
    }
    const shifts = segmentShifts(target, row.shiftId);
    const rowsOfLine = [...line.shifts];
    for (const shift of shifts) {
      const shiftId = shift === undefined ? WHOLE_DAY : String(shift.id);
      if (rowsOfLine.some((item) => item.shiftId === shiftId)) continue;
      rowsOfLine.push(
        shift === undefined
          ? { shiftId, label: '하루 전체' }
          : { shiftId, label: shift.name, time: shiftTime(shift) },
      );
    }
    const order = (shiftId: string) =>
      target.shifts?.find((item) => String(item.id) === shiftId)?.startTime ?? '';
    line.shifts = rowsOfLine.sort((a, b) => order(a.shiftId).localeCompare(order(b.shiftId)));
  }
  const calendarDates = (() => {
    if (!ready.length) return [];
    try {
      return segmentDates(readyDates[0]!, readyDates.at(-1)!);
    } catch {
      return [];
    }
  })();
  const cellMap = new Map(
    cells.map((cell) => [cellKey(cell.date, cell.lineId, cell.shiftId), cell]),
  );
  /*
   * 다른 계획이 찬 칸의 품목코드 · 생산량(사용자 지시 2026-12-02 「품목 코드와 계획 수량만」) — 다른 ERP W/O 계획은 조회한
   * 값, 이 화면이 이미 가진 계획은 그 ERP W/O 의 품목과 그 계획의 생산량.
   */
  const takenItemCodes = new Map<string, string>();
  const takenItemQuantities = new Map<string, number>();
  for (const cell of cells) {
    if (cell.takenBy === undefined) continue;
    const key = lineDayKey(cell.date, cell.lineId);
    const day = takenCodes?.get(key);
    const qtyDay = takenQuantities?.get(key);
    const own = existing.find(
      (row) =>
        row.planDate === cell.date &&
        row.plannedLineId === cell.lineId &&
        (row.plannedShiftId === cell.shiftId || row.plannedShiftId === WHOLE_DAY),
    );
    const code =
      day?.get(cell.shiftId) ??
      day?.get(WHOLE_DAY) ??
      (own === undefined ? undefined : targetOf(own.owner)?.itemCode);
    const qty =
      qtyDay?.get(cell.shiftId) ??
      qtyDay?.get(WHOLE_DAY) ??
      (own === undefined ? undefined : Number(own.plannedQty) || undefined);
    const at = cellKey(cell.date, cell.lineId, cell.shiftId);
    if (code) takenItemCodes.set(at, code);
    if (qty !== undefined) takenItemQuantities.set(at, qty);
  }
  const entries = new Map<string, CalendarEntry>();
  for (const row of edited) {
    const order = orders.find((item) => item.id === row.owner);
    entries.set(cellKey(row.planDate, row.plannedLineId, row.plannedShiftId), {
      key: resultKey(row),
      qty: row.plannedQty,
      editable: true,
      ...(!isSingle && order ? { ownerLabel: order.orderNo ?? order.label } : {}),
    });
  }

  /* 알림은 한 자리에 하나 — 적용 실패 → 한도 초과 → 칸 수량 → 최대 수량 부족 → 조건 오류 순. */
  const alert: { title: string; detail?: string } | null = message
    ? { title: message }
    : overs.length
      ? overs.length === 1
        ? { title: overs[0]!.title, detail: overs[0]!.detail }
        : {
            title: overs.map((over) => over.title).join(' '),
            detail: overs.map((o) => o.detail).join(' / '),
          }
      : resultError
        ? { title: resultError }
        : shortages.length === 1
          ? shortageMessage(orders, shortages[0]!)
          : shortages.length > 1
            ? {
                title: shortages.map((item) => shortageMessage(orders, item).title).join(' '),
                detail: shortageMessage(orders, shortages[0]!).detail,
              }
            : previewError
              ? { title: previewError }
              : dataFailed
                ? { title: '가동 시간과 기존 계획을 조회하지 못했습니다. 다시 열어 주세요.' }
                : null;
  const applyBlock = disabled
    ? '편집할 수 없는 상태입니다.'
    : !active.length
      ? '분배할 조건이 없습니다.'
      : !allReady
        ? '생산 라인, 분배 기간, 교대, 분배 수량을 모두 입력해 주세요.'
        : dataPending
          ? '가동 시간과 기존 계획을 확인하는 중입니다.'
          : alert
            ? alert.title
            : !finalDrafts.length
              ? '분배할 수량이 없습니다.'
              : '';

  /** 조건의 기본 표준 C/T — 그 라인 기본 금형의 사용 캐비티로 기준 수량을 정한다(서버 #1222). */
  const cycleInfoOf = (row: DistributionSegment): CycleInfo => {
    const target = targetOf(row.owner);
    if (!target) return { base: null };
    const own =
      target.itemId === undefined
        ? undefined
        : lineContexts.get(row.id)?.changeovers.get(target.itemId);
    const base = baseCycle(target, own?.activeCavityCount);
    const line = lineContexts.get(row.id);
    const minutes = (seconds: number | null | undefined) =>
      seconds === null || seconds === undefined ? null : seconds / 60;
    return {
      base,
      /* 그 라인의 생산 전환 기본 시간 — 품목 설비 · 금형 연결 값(서버 #1216). 라인 정보를 받은 뒤에만. */
      ...(line
        ? {
            changeover: {
              moldChangeMinutes: minutes(own?.moldChangeSeconds),
              purgeMinutes: minutes(own?.purgeSeconds),
            },
          }
        : {}),
      ...(own?.cavityCount != null &&
      own.activeCavityCount != null &&
      cycleFromMold(target, own.activeCavityCount)
        ? { cavity: { count: own.cavityCount, active: own.activeCavityCount } }
        : {}),
    };
  };
  const allocatedOf = (owner: string) =>
    sum(rows.filter((row) => row.owner === owner && !row.applied).map(segmentQuantity));
  const placedOf = (owner: string) =>
    preview && !resultError
      ? sum(finalDrafts.filter((row) => row.owner === owner).map((row) => Number(row.plannedQty)))
      : allocatedOf(owner);

  const change = (key: string, patch: Partial<DistributionSegment>) => {
    setRows((current) =>
      current.map((row) => (row.id === key ? { ...row, ...patch, applied: false } : row)),
    );
    setDirty(true);
    setOverrides({});
    setMessage('');
  };
  const toggleOpen = () => {
    if (!open && rows.length === 0) {
      const initial = orders
        .filter((order) => order.pending > 0)
        .map((order) => createRow(order.id, String(order.pending)));
      setRows(initial);
      baseline.current = initial;
      baselineOverrides.current = {};
    } else if (!open && Object.keys(lastApplied).length) {
      if (!reopened.length) {
        /*
         * 지난 분배로 넣은 줄이 편성 표에 남지 않았다. 저장됐으면 조건을 「반영됨」으로 두고(다시 세면 두 번 넣는다), 모두
         * 지워졌으면 같은 조건으로 새로 센다.
         */
        const saved = givenExisting.some(
          (row) => row.draftKey === undefined && lastApplied[resultKey(row)] !== undefined,
        );
        const next = saved ? rows.map((row) => ({ ...row, applied: true })) : rows;
        setRows(next);
        baseline.current = next;
        baselineOverrides.current = {};
        setOverrides({});
        setLastApplied({});
      } else {
        /* 편성 표에서 그 뒤 고친 수량 · 지운 칸을 칸 수량에 덧씌워 지금 편성과 같게 보인다. */
        const onBoard = new Map(reopened.map((row) => [resultKey(row), row.plannedQty]));
        const synced = { ...appliedOverrides.current };
        for (const [slot, qty] of Object.entries(lastApplied)) {
          const now = onBoard.get(slot) ?? '';
          if (now !== qty) synced[slot] = now;
        }
        setOverrides(synced);
        baselineOverrides.current = synced;
      }
    }
    setOpen(!open);
  };
  const closeDialog = () => setOpen(false);
  const selectedOrders = rows
    .filter((row) => selected.includes(row.id))
    .map((row) => orders.find((order) => order.id === row.owner))
    .filter((order): order is DistributionTarget => !!order);
  const commonLines = orders
    .flatMap((order) => order.lines)
    .filter((line, index, all) => all.findIndex((item) => item.id === line.id) === index)
    .filter((line) =>
      selectedOrders.every((order) => order.lines.some((item) => item.id === line.id)),
    );
  const ordinal = (row: DistributionSegment) => rows.findIndex((item) => item.id === row.id) + 1;
  const visibleRows = rows.filter((row) => row.owner === focusedOrder?.id);

  const single =
    singleOrder &&
    (() => {
      const placed = placedOf(singleOrder.id);
      const left = Number((singleOrder.pending - placed).toFixed(6));
      const over = left < 0;
      return (
        <section className="dist-summary" aria-label="분배 수량">
          <div className="dist-summary-head">
            <div className="dist-summary-order">
              <span>{singleOrder.orderNo ?? singleOrder.label}</span>
              {/* 품목코드를 품목명 앞에, 품목명과 같은 크기 · 굵기로(사용자 지시 2026-12-02). */}
              <p className="dist-summary-item">
                {singleOrder.itemCode && <span>{singleOrder.itemCode}</span>}
                {singleOrder.itemName && <strong>{singleOrder.itemName}</strong>}
              </p>
            </div>
            <div className="dist-summary-figures">
              <div className="dist-summary-ratio">
                <span>분배 수량 / {limitLabel(singleOrder)}</span>
                <p className={over ? 'is-over' : undefined}>
                  <strong>{formatQty(placed)}</strong>
                  <span>
                    {' '}
                    / {formatQty(singleOrder.pending)} {singleOrder.unit}
                  </span>
                </p>
              </div>
              <p className={`dist-summary-left${over ? ' is-over' : ''}`}>
                {over ? '초과' : '미분배'}{' '}
                <strong>
                  {formatQty(Math.abs(left))} {singleOrder.unit}
                </strong>
              </p>
            </div>
          </div>
          {/* 분배 수량 / 미계획 수량 진행바는 두지 않는다(사용자 지시 2026-12-02) — 숫자로 본다. */}
        </section>
      );
    })();

  return (
    <section className="erp-wo-distribution">
      <div className="erp-wo-distribution-actions">
        <Button
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={`${id}-conditions`}
          disabled={disabled}
          onClick={toggleOpen}
        >
          자동 분배
        </Button>
        <Button
          size="md"
          variant="text"
          className="erp-wo-distribution-help-trigger"
          aria-label="자동 분배 도움말"
          aria-haspopup="dialog"
          onClick={() => setHelpOpen(true)}
        >
          ?
        </Button>
      </div>
      {helpOpen && <DistributionHelp onClose={() => setHelpOpen(false)} />}
      {open && (
        <Dialog
          open
          size="lg"
          title="자동 분배"
          className="dialog-icon-auto erp-wo-distribution-dialog"
          closeOnBackdropClick={false}
          showCloseButton={false}
          /* 닫아도 조건은 남는다(Esc 도 닫는다). 분배안 적용 뒤에야 계획이 늘어난다. */
          footer={
            <>
              <Button variant="outlined" onClick={closeDialog}>
                닫기
              </Button>
              <Button
                variant="outlined"
                disabled={disabled || !dirty}
                onClick={() => {
                  setRows(baseline.current);
                  setOverrides(baselineOverrides.current);
                  setMessage('');
                  setDirty(false);
                }}
              >
                조건 초기화
              </Button>
              <Button
                aria-describedby={`${id}-apply-note`}
                disabled={applyBlock !== ''}
                onClick={() => {
                  if (lock.current || applyBlock) return;
                  lock.current = true;
                  try {
                    if (finalDrafts.some((row) => row.planDate < plantToday()))
                      throw new Error('계획일이 지났습니다. 분배 기간을 다시 확인하세요.');
                    /*
                     * 지난 분배로 넣은 줄이 남은 칸은 그 줄을 고치고(수량), 이번에 없는 칸의 줄은 뺀다 — 새 칸만 더한다. 조건 · 칸
                     * 수량은 그대로 두어 다시 열면 이 분배가 보인다(사용자 지시 2026-12-02).
                     */
                    const slots = new Map(reopened.map((row) => [resultKey(row), row]));
                    const kept = new Set(finalDrafts.map(resultKey));
                    const replace: DistributionReplace = reopened.length
                      ? {
                          update: finalDrafts.flatMap((row) => {
                            const was = slots.get(resultKey(row));
                            return was?.draftKey === undefined
                              ? []
                              : [
                                  {
                                    key: was.draftKey,
                                    owner: row.owner,
                                    plannedQty: row.plannedQty,
                                    ...(row.planDateSourceCode
                                      ? { planDateSourceCode: row.planDateSourceCode }
                                      : {}),
                                  },
                                ];
                          }),
                          remove: reopened
                            .filter((row) => !kept.has(resultKey(row)))
                            .map((row) => ({ key: row.draftKey!, owner: row.owner })),
                        }
                      : NO_REPLACE;
                    onApply(
                      finalDrafts.filter((row) => !slots.has(resultKey(row))),
                      replace,
                    );
                    setLastApplied(
                      Object.fromEntries(
                        finalDrafts.map((row) => [resultKey(row), row.plannedQty]),
                      ),
                    );
                    appliedOverrides.current = overrides;
                    baselineOverrides.current = overrides;
                    baseline.current = rows;
                    setDirty(false);
                    setMessage('');
                    setSelected([]);
                    setOpen(false);
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : '적용하지 못했습니다.');
                  } finally {
                    lock.current = false;
                  }
                }}
              >
                분배안 적용
              </Button>
            </>
          }
          onClose={closeDialog}
        >
          <div id={`${id}-conditions`} className="dist-body">
            {single ?? (
              <div className="dist-orders">
                <h3 className="section-title">
                  ERP W/O별 분배 수량 <span className="field-note">{orders.length}건</span>
                </h3>
                <div className="erp-wo-preview-scroll">
                  <table className="erp-wo-distribution-owner-table">
                    <caption className="visually-hidden">ERP W/O별 분배 수량</caption>
                    <thead>
                      <tr>
                        <th>ERP W/O</th>
                        <th>미계획 수량</th>
                        <th>분배 수량</th>
                        <th>미분배 수량</th>
                      </tr>
                    </thead>
                    <tbody>
                      {orders.map((order) => {
                        const placed = placedOf(order.id),
                          left = Number((order.pending - placed).toFixed(6));
                        return (
                          <tr
                            key={order.id}
                            data-active={order.id === focusedOrder?.id}
                            aria-label={`${order.label} 분배 조건`}
                            aria-current={order.id === focusedOrder?.id || undefined}
                            tabIndex={0}
                            onKeyDown={(event) => {
                              if (event.key !== 'Enter' && event.key !== ' ') return;
                              event.preventDefault();
                              setActiveOwner(order.id);
                            }}
                            onClick={() => setActiveOwner(order.id)}
                          >
                            <td className="erp-wo-distribution-owner-number">
                              {order.orderNo ?? order.label}
                            </td>
                            <td>
                              {formatQty(order.availableQty ?? order.pending)} {order.unit}
                              {order.availableQty !== undefined &&
                                order.pending < order.availableQty && (
                                  <span className="field-note">
                                    이번 계획 수량 {formatQty(order.pending)} {order.unit}
                                  </span>
                                )}
                            </td>
                            <td>
                              {formatQty(placed)} {order.unit}
                            </td>
                            <td className={left < 0 ? 'dist-owner-over' : undefined}>
                              {left < 0 ? '초과 ' : ''}
                              {formatQty(Math.abs(left))} {order.unit}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {alert && (
              <AlertBanner variant="error" title={shortenDatesIn(alert.title)}>
                {alert.detail === undefined ? undefined : shortenDatesIn(alert.detail)}
              </AlertBanner>
            )}

            {/*
             * 일괄 적용 옵션 — 조건을 둘 이상 고르면 [일괄 변경] 단추 없이 바로 나타난다(사용자 지시 2026-12-02). [취소]는 입력한
             * 값을 비우고 선택도 풀어 닫는다.
             */}
            {canBulkEdit && selected.length >= 2 && (
              <section className="erp-wo-common-conditions" aria-label="일괄 적용 옵션">
                <div className="erp-wo-common-conditions-header">
                  <span>일괄 적용 옵션</span>
                </div>
                {
                  <>
                    <div className="erp-wo-distribution-fields" id={`${id}-common-fields`}>
                      <div className="field-cell erp-wo-distribution-period">
                        <span className="field-label">공통 분배 기간</span>
                        <DistributionPeriodPicker
                          label="공통 분배 기간"
                          value={commonPeriodChanged ? [commonStart, commonEnd] : ['', '']}
                          placeholder="변경하지 않음"
                          disabled={disabled || !selected.length}
                          onChange={([start, end]) => {
                            setCommonPeriodChanged(true);
                            setCommonStart(start);
                            setCommonEnd(end);
                          }}
                        />
                        {commonPeriodChanged && (
                          <Button
                            variant="text"
                            size="sm"
                            onClick={() => setCommonPeriodChanged(false)}
                          >
                            기간 변경 해제
                          </Button>
                        )}
                      </div>
                      <div className="field-cell">
                        <span className="field-label">공통 생산 라인</span>
                        <DistributionLinePicker
                          label="공통 생산 라인"
                          lines={commonLines}
                          value={commonLine}
                          emptyLabel="변경하지 않음"
                          disabled={disabled || !selected.length}
                          optional
                          onChange={setCommonLine}
                        />
                      </div>
                      <div className="field-cell">
                        <span className="field-label">공통 교대</span>
                        <Select
                          aria-label="공통 교대"
                          size="sm"
                          value={commonShift}
                          disabled={disabled || !selected.length}
                          options={[
                            { value: '', label: '변경하지 않음' },
                            ...shiftChoices(
                              shiftsOfOwner(selectedOrders[0]?.id ?? focusedOrder?.id ?? '') ?? [],
                            ),
                          ]}
                          onChange={setCommonShift}
                        />
                      </div>
                      <div className="field-cell">
                        <span className="field-label">공통 휴일 편성</span>
                        <Select
                          aria-label="공통 휴일 편성"
                          size="sm"
                          value={commonHoliday}
                          disabled={disabled || !selected.length}
                          options={[
                            { value: '', label: '변경하지 않음' },
                            { value: 'no', label: '미포함' },
                            { value: 'yes', label: '포함' },
                          ]}
                          onChange={setCommonHoliday}
                        />
                      </div>
                      <div className="erp-wo-common-conditions-actions">
                        <Button
                          variant="outlined"
                          size="sm"
                          onClick={() => {
                            setSelected([]);
                            setCommonPeriodChanged(false);
                            setCommonLine('');
                            setCommonHoliday('');
                            setCommonShift('');
                          }}
                        >
                          취소
                        </Button>
                        <Button
                          size="sm"
                          disabled={
                            disabled ||
                            !selected.length ||
                            (!commonPeriodChanged && !commonLine && !commonHoliday && !commonShift)
                          }
                          onClick={() => {
                            try {
                              if (commonPeriodChanged) segmentDates(commonStart, commonEnd);
                              if (
                                commonLine &&
                                selectedOrders.some(
                                  (order) =>
                                    !order.lines.some((line) => String(line.id) === commonLine),
                                )
                              )
                                throw new Error(
                                  '선택 조건에 공통으로 사용할 수 있는 라인을 고르세요.',
                                );
                              setRows((current) =>
                                current.map((row) =>
                                  selected.includes(row.id)
                                    ? {
                                        ...row,
                                        ...(commonPeriodChanged
                                          ? { start: commonStart, end: commonEnd }
                                          : {}),
                                        ...(commonHoliday
                                          ? { includeHolidays: commonHoliday === 'yes' }
                                          : {}),
                                        ...(commonLine ? { lineId: commonLine } : {}),
                                        ...(commonShift ? { shiftId: commonShift } : {}),
                                        applied: false,
                                      }
                                    : row,
                                ),
                              );
                              setDirty(true);
                              setOverrides({});
                              setMessage('');
                              /* 적용 결과 안내 문구는 두지 않는다 — 표의 값이 바로 바뀐다(사용자 지시 2026-12-02). */
                              setCommonPeriodChanged(false);
                              setCommonLine('');
                              setCommonHoliday('');
                              setCommonShift('');
                            } catch (error) {
                              setMessage(
                                error instanceof Error ? error.message : '공통 조건을 확인하세요.',
                              );
                            }
                          }}
                        >
                          적용
                        </Button>
                      </div>
                    </div>
                  </>
                }
              </section>
            )}

            {focusedOrder && (
              <section className="dist-conditions" aria-label="분배 조건">
                <div className="dist-conditions-head">
                  <h3 className="section-title">
                    {isSingle
                      ? '분배 조건'
                      : `${focusedOrder.orderNo ?? focusedOrder.label} 분배 조건`}
                  </h3>
                </div>
                {visibleRows.length > 0 ? (
                  <DistributionConditionTable
                    rows={visibleRows}
                    numberOf={ordinal}
                    targetOf={targetOf}
                    shiftsOf={shiftsOfOwner}
                    cycleOf={cycleInfoOf}
                    selectable={canBulkEdit}
                    selected={selected}
                    allSelected={rows.length > 0 && rows.every((row) => selected.includes(row.id))}
                    someSelected={rows.some((row) => selected.includes(row.id))}
                    onSelectAll={(checked) => setSelected(checked ? rows.map((row) => row.id) : [])}
                    disabled={disabled}
                    onSelect={(rowId, checked) =>
                      setSelected((current) =>
                        checked
                          ? [...new Set([...current, rowId])]
                          : current.filter((key) => key !== rowId),
                      )
                    }
                    onChange={change}
                    onRemove={(rowId) => {
                      const remaining = rows.filter((item) => item.id !== rowId);
                      setRows(remaining);
                      if (!remaining.some((item) => !item.applied)) {
                        baseline.current = remaining;
                        setDirty(false);
                      } else setDirty(true);
                      setSelected((current) => current.filter((key) => key !== rowId));
                      setOverrides({});
                    }}
                  />
                ) : (
                  <p className="field-note">이 ERP W/O에 분배 조건이 없습니다.</p>
                )}
                {/* 생산 라인 추가는 표 아래 점선 줄 전체(사용자 결정 2026-12-02 「A」) — 새 줄이 생길 자리에서 누른다. */}
                <button
                  type="button"
                  className="dist-condition-add"
                  disabled={disabled || focusedOrder.pending <= 0}
                  onClick={() => {
                    const created = createRow(
                      focusedOrder.id,
                      String(Math.max(0, focusedOrder.pending - allocatedOf(focusedOrder.id))),
                    );
                    setRows((current) => [...current, created]);
                    setDirty(true);
                    setOverrides({});
                  }}
                >
                  <Icon name="add" size={18} />
                  생산 라인 추가
                </button>
              </section>
            )}

            {ready.length > 0 && !dataPending ? (
              <DistributionCalendar
                key={calendarDates[0] ?? ''}
                dates={calendarDates}
                lines={calendarLines}
                cells={cellMap}
                takenItemCodes={takenItemCodes}
                takenItemQuantities={takenItemQuantities}
                entries={entries}
                unit={focusedOrder?.unit ?? ''}
                disabled={disabled}
                onChange={(key, value) => {
                  setOverrides((current) => ({ ...current, [key]: value }));
                  setMessage('');
                }}
              />
            ) : (
              <p className="dist-calendar-empty" role="status">
                {dataPending
                  ? '가동 시간과 기존 계획을 확인하는 중입니다.'
                  : '조건을 모두 입력하면 미리보기가 나타납니다.'}
              </p>
            )}
            <p id={`${id}-apply-note`} className="visually-hidden">
              {applyBlock ||
                '적용한 결과는 미저장 계획이며 하단에서 저장하세요. 분배 조건은 현재 생산계획 편집 중에만 유지됩니다.'}
            </p>
          </div>
        </Dialog>
      )}
    </section>
  );
};
