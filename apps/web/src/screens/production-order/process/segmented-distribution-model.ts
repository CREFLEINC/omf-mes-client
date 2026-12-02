import {
  WHOLE_DAY,
  lineShiftTakenBy,
  takeLineShift,
  takenLineShifts,
  type TakenLineShifts,
} from './line-day-plans';
import { shiftSeconds, type PlanShift } from './plan-shifts';
import { shiftPlanDate } from './plan-view-model';
import type { PlanLine } from './plan-step';

export interface ScheduledDraft {
  planDateSourceCode?: 'SYSTEM' | 'USER';
  planDate: string;
  plannedLineId: string;
  /** 교대. 빈 값은 교대를 모르는 계획(그날 모든 교대를 차지)이다. */
  plannedShiftId: string;
  plannedQty: string;
}

export interface DistributionTarget {
  plantId?: number | null;
  id: string;
  label: string;
  orderNo?: string;
  itemCode?: string;
  itemName?: string;
  availableQty?: number;
  unit: string;
  pending: number;
  startDate?: string;
  lineId?: string;
  decimalScale?: number;
  /** 병목 공정의 표준 C/T(초). */
  bottleneckCycleTimeSec?: number | null;
  /** 그 표준 C/T 동안 만드는 수량(Routing 공정 기준 수량, 없으면 1 — 사용자 결정 2026-12-02). */
  cycleQty?: number;
  cycleTimeUnavailable?: boolean;
  lines: readonly PlanLine[];
  /**
   * 그 공장의 활성 교대. 주면 조건마다 교대를 골라야 한다(사용자 결정 2026-12-02). 모르면(공장 미상 · 받는 중) 주지 않는다 —
   * 교대 없이 하루 전체로 본다.
   */
  shifts?: readonly PlanShift[];
}

/**
 * 조건의 교대 — 「주야간 모두」(사용자 지시 2026-12-02 「교대는 radio 로 주야간 모두, 주간, 야간 … 기본은 주야간 모두」).
 * 공장의 교대 전부를 시작 시각 순으로 쓴다. 교대는 공장마다 둘까지다(사용자 2026-12-02 「교대가 셋인 경우는 없음」).
 */
export const ALL_SHIFTS = '*';

export interface DistributionSegment {
  id: string;
  owner: string;
  start: string;
  end: string;
  lineId: string;
  /** 교대 하나의 번호, 또는 `ALL_SHIFTS`(주야간 모두). */
  shiftId: string;
  mode: 'equal' | 'daily';
  quantity: string;
  /** 일별 직접 입력 — 열쇠는 `dailyKey`(교대 하나면 날짜). */
  daily: Record<string, string>;
  applied?: boolean;
  includeHolidays?: boolean;
  /**
   * 이번 분배에서만 쓰는 기준 수량 — 비우면 대상의 기준 수량(금형 사용 캐비티 수, 없으면 1)을 쓴다. 캐비티 하나가 막혀 4개 중
   * 3개만 나오는 때를 계획 단에서 바로잡는다(사용자 결정 2026-12-02 「A, B」의 B). 저장하지 않는다.
   */
  cycleQty?: string;
}
export interface OwnedDraft extends ScheduledDraft {
  owner: string;
}
/** 균등 배분이 건너뛴 칸 — 그 라인 · 교대에 이미 계획이 있었다(`by` 는 그 계획의 ERP W/O). */
export interface SkippedLineDay {
  owner: string;
  date: string;
  lineId: string;
  shiftId: string;
  by: string;
}
/** 표준 C/T 상한으로 다 넣지 못한 수량 — 기간 안 교대 칸의 최대 수량을 다 썼다. */
export interface CapacityShortage {
  owner: string;
  /** 넣지 못한 수량. */
  quantity: number;
  /** 그 조건이 쓸 수 있던 최대 수량 합. */
  capacity: number;
}
/** 교대 달력의 한 칸 — 라인 · 날 · 교대. */
export interface DistributionCell {
  date: string;
  lineId: string;
  /** 교대 번호. 교대를 모르면 `WHOLE_DAY`. */
  shiftId: string;
  /** 최대 생산 가능 수량(교대 시간 ÷ 표준 C/T). 표준 C/T 나 가동 시간을 모르면 없다. */
  capacity?: number;
  /** 다른 계획이 차지한 칸 — 그 계획의 ERP W/O 번호. */
  takenBy?: string;
  /** 휴일이고 그 조건이 휴일을 넣지 않는다. */
  holiday: boolean;
}
export interface SegmentPreview {
  drafts: OwnedDraft[];
  skipped: SkippedLineDay[];
  shortages: CapacityShortage[];
  orders: { id: string; label: string; unit: string; added: number; pending: number }[];
}
export type CalendarDays = ReadonlyMap<
  string,
  readonly { date: string; statusCode: string; capacityQty?: number }[]
>;

/**
 * 표준 C/T — `seconds` 동안 `qty` 만큼 만든다(사용자 결정 2026-12-02 「단위 표준 C/T 시간 동안에 기준 수량 N 만큼 생산이
 * 가능한 건데, 금형 캐비티는 참고로 표시하고 이 공정에서 기준 수량을 추가하고 거기서 가져오는 것으로」).
 */
export interface StandardCycle {
  seconds: number;
  qty: number;
}

/**
 * 병목 공정 — 1개당 시간(표준 C/T ÷ 기준 수량)이 가장 긴 공정. 공정이 없거나 하나라도 표준 C/T 가 없으면 `null`.
 * 기준 수량이 없으면 1 이다(서버가 칸을 내기 전 · 옛 공정).
 */
export const bottleneckCycle = (
  operations: readonly {
    standardCycleTimeSec?: number | null;
    standardCycleQty?: number | null;
  }[],
): StandardCycle | null => {
  const cycles = operations.map((operation) => ({
    seconds: operation.standardCycleTimeSec,
    qty: operation.standardCycleQty ?? 1,
  }));
  if (
    !cycles.length ||
    cycles.some(
      (cycle) =>
        cycle.seconds == null ||
        !Number.isFinite(cycle.seconds) ||
        cycle.seconds <= 0 ||
        !Number.isFinite(cycle.qty) ||
        cycle.qty <= 0,
    )
  )
    return null;
  return cycles.reduce<StandardCycle>(
    (worst, cycle) =>
      cycle.seconds! / cycle.qty > worst.seconds / worst.qty
        ? { seconds: cycle.seconds!, qty: cycle.qty }
        : worst,
    { seconds: cycles[0]!.seconds!, qty: cycles[0]!.qty },
  );
};
const SCALE = 1_000_000;
const amount = (value: string | number): number => {
  const text =
    typeof value === 'number' &&
    Number.isFinite(value) &&
    Math.abs(value - Number(value.toFixed(6))) <= Number.EPSILON * Math.max(1, Math.abs(value)) * 8
      ? String(Number(value.toFixed(6)))
      : String(value).trim();
  const number = Number(text);
  const scaled = Math.round(number * SCALE);
  if (
    !/^\d+(?:\.\d{1,6})?$/.test(text) ||
    !Number.isFinite(number) ||
    !Number.isSafeInteger(scaled)
  )
    throw new Error('수량은 0 이상, 소수 여섯 자리 이내로 입력하세요.');
  return scaled;
};
const add = (a: number, b: number) => {
  if (!Number.isSafeInteger(a + b)) throw new Error('합산 수량이 처리 가능한 범위를 초과합니다.');
  return a + b;
};
export const segmentDates = (start: string, end: string): string[] => {
  if (
    !start ||
    !end ||
    shiftPlanDate(start, 0) !== start ||
    shiftPlanDate(end, 0) !== end ||
    start > end
  )
    throw new Error('시작일과 종료일을 확인하세요.');
  const dates: string[] = [];
  for (let date = start; date <= end; date = shiftPlanDate(date, 1)) {
    if (dates.length >= 366) throw new Error('한 분배 조건은 최대 366일까지 편성할 수 있습니다.');
    dates.push(date);
  }
  return dates;
};

/** 균등 배분 — 입력 수량의 자릿수(또는 단위 소수 자릿수)를 지키고 나머지를 앞 칸부터 하나씩 더 준다. */
const splitEqually = (quantity: string, count: number, decimalScale?: number): number[] => {
  const total = amount(quantity);
  if (total <= 0) throw new Error('분배 수량은 0보다 커야 합니다.');
  const trimmed = quantity.trim().replace(/0+$/, '');
  const precision =
    decimalScale ?? (quantity.includes('.') ? (trimmed.split('.')[1]?.length ?? 0) : 0);
  if (!Number.isInteger(precision) || precision < 0 || precision > 6)
    throw new Error('단위 소수 자릿수를 확인하세요.');
  const step = 10 ** (6 - precision);
  if (total % step !== 0) throw new Error(`수량은 단위 소수 ${precision}자리 이내로 입력하세요.`);
  const units = Math.round(total / step);
  const base = Math.floor(units / count),
    remainder = units % count;
  return Array.from({ length: count }, (_, index) => (base + (index < remainder ? 1 : 0)) * step);
};

/** 균등 배분은 입력 수량의 자릿수를 유지하고 나머지를 앞 날짜부터 배정한다. */
export const expandSegment = (
  segment: DistributionSegment,
  decimalScale?: number,
  excludedDates: ReadonlySet<string> = new Set(),
): { date: string; quantity: string }[] => {
  const dates = segmentDates(segment.start, segment.end).filter(
    (date) => segment.mode === 'daily' || !excludedDates.has(date),
  );
  if (dates.length === 0)
    throw new Error(
      '기간 안에 편성 가능한 날짜가 없습니다(휴일과 이미 계획이 있는 날 제외). 분배 기간이나 생산 라인을 바꾸세요.',
    );
  if (segment.mode === 'daily')
    return dates.map((date) => ({
      date,
      quantity: String(amount(segment.daily[date] || '0') / SCALE),
    }));
  const pieces = splitEqually(segment.quantity, dates.length, decimalScale);
  return dates.map((date, index) => ({ date, quantity: String(pieces[index]! / SCALE) }));
};

const byStartTime = (a: PlanShift, b: PlanShift) => a.startTime.localeCompare(b.startTime);

/**
 * 조건이 쓰는 교대 — 주야간 모두면 공장 교대 전부(시작 시각 순), 하나를 골랐으면 그 교대, 교대를 모르면 하루 전체(`undefined`).
 * 골라야 하는데 비었거나 없는 교대면 빈 배열이다.
 */
export const segmentShifts = (
  target: Pick<DistributionTarget, 'shifts'>,
  shiftId: string,
): (PlanShift | undefined)[] => {
  if (target.shifts === undefined) return [undefined];
  if (shiftId === ALL_SHIFTS) return [...target.shifts].sort(byStartTime);
  const shift = target.shifts.find((item) => String(item.id) === shiftId);
  return shift === undefined ? [] : [shift];
};

/** 일별 직접 입력 열쇠 — 교대가 하나면 날짜, 여럿이면 날짜와 교대. */
export const dailyKey = (date: string, shiftId: string, multiShift: boolean): string =>
  multiShift ? `${date}@${shiftId}` : date;

/** 조건이 쓰는 기준 수량 — 이번 분배에서 고친 값, 없으면 대상의 기준 수량, 그것도 없으면 1. 잘못된 값이면 `null`. */
export const segmentCycleQty = (
  target: Pick<DistributionTarget, 'cycleQty'>,
  segment: Pick<DistributionSegment, 'cycleQty'>,
): number | null => {
  const text = segment.cycleQty?.trim() ?? '';
  if (text === '') return target.cycleQty ?? 1;
  const value = Number(text);
  return /^\d+(?:\.\d{1,6})?$/.test(text) && value > 0 ? value : null;
};

/**
 * 교대 칸의 최대 수량 — 교대 시간 ÷ 표준 C/T × 기준 수량(단위 소수 자릿수에서 버림). 가동하지 않는 날(하루 상한 0)은 0.
 * 교대를 모르면 서버의 하루 상한(기준 수량 1 로 센 값)에 기준 수량을 곱한다.
 */
const slotCapacity = (
  target: DistributionTarget,
  shift: PlanShift | undefined,
  dayCapacity: number | undefined,
  qty: number,
): number | undefined => {
  if (dayCapacity === undefined || target.bottleneckCycleTimeSec == null) return undefined;
  if (dayCapacity === 0) return 0;
  const scale = 10 ** (target.decimalScale ?? 6);
  const units =
    shift === undefined
      ? dayCapacity * qty * scale
      : (shiftSeconds(shift) * qty * scale) / target.bottleneckCycleTimeSec;
  /* 나눗셈의 부동소수 오차로 정수 경계 바로 아래가 되는 것을 막는다(5459.999… → 5460). */
  return Math.floor(units + 1e-9) / scale;
};

interface Slot {
  date: string;
  shift: PlanShift | undefined;
  shiftId: string;
  takenBy: string | undefined;
  holiday: boolean;
  capacity: number | undefined;
}

/** 조건 하나의 교대 칸 — 날짜 순, 같은 날은 교대 시작 시각 순. */
const slotsOf = (
  target: DistributionTarget,
  segment: DistributionSegment,
  occupied: TakenLineShifts,
  days: readonly { date: string; statusCode: string; capacityQty?: number }[] | undefined,
): Slot[] => {
  const byDate = new Map((days ?? []).map((day) => [day.date, day]));
  const shifts = segmentShifts(target, segment.shiftId);
  const qty = segmentCycleQty(target, segment) ?? target.cycleQty ?? 1;
  return segmentDates(segment.start, segment.end).flatMap((date) =>
    shifts.map((shift) => {
      const shiftId = shift === undefined ? WHOLE_DAY : String(shift.id);
      const day = byDate.get(date);
      return {
        date,
        shift,
        shiftId,
        takenBy: lineShiftTakenBy(occupied, date, segment.lineId, shiftId),
        holiday: !segment.includeHolidays && day?.statusCode === 'HOLIDAY',
        capacity: slotCapacity(target, shift, day?.capacityQty, qty),
      };
    }),
  );
};

const ownerNameOf = (targets: readonly DistributionTarget[]) => {
  const lookup = new Map(targets.map((target) => [target.id, target]));
  return (owner: string) => {
    const target = lookup.get(owner);
    return target?.orderNo ?? target?.label ?? owner;
  };
};

/** 조건이 다 채워졌나 — 라인 · 기간 · (교대를 아는 공장이면) 교대 · 수량. */
export const segmentReady = (
  target: DistributionTarget | undefined,
  segment: DistributionSegment,
) =>
  target !== undefined &&
  !!segment.start &&
  !!segment.end &&
  segment.start <= segment.end &&
  target.lines.some((line) => String(line.id) === segment.lineId) &&
  segmentShifts(target, segment.shiftId).length > 0 &&
  (segment.mode === 'daily' || segment.quantity.trim() !== '');

/**
 * 교대 달력 칸 — 적용 전 조건이 쓰는 라인 · 날 · 교대마다 최대 수량, 다른 계획, 휴일. 칸에 넣을 수량과 따로 구해, 수량이 틀려도
 * 달력은 보인다. 같은 칸을 두 조건이 쓰면 앞 조건의 판정을 남긴다.
 */
export const distributionCells = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
  existing: readonly OwnedDraft[],
  calendarBySegment: CalendarDays | undefined,
  taken: TakenLineShifts = new Map(),
): DistributionCell[] => {
  const ownerName = ownerNameOf(targets);
  const occupied = takenLineShifts(
    existing.map((row) => ({ ...row, by: ownerName(row.owner) })),
    taken,
  );
  const cells = new Map<string, DistributionCell>();
  for (const segment of segments) {
    if (segment.applied) continue;
    const target = targets.find((item) => item.id === segment.owner);
    if (!segmentReady(target, segment)) continue;
    let slots: Slot[];
    try {
      slots = slotsOf(target!, segment, occupied, calendarBySegment?.get(segment.id));
    } catch {
      continue;
    }
    for (const slot of slots) {
      const key = JSON.stringify([slot.date, segment.lineId, slot.shiftId]);
      if (cells.has(key)) continue;
      cells.set(key, {
        date: slot.date,
        lineId: segment.lineId,
        shiftId: slot.shiftId,
        ...(slot.capacity === undefined ? {} : { capacity: slot.capacity }),
        ...(slot.takenBy === undefined ? {} : { takenBy: slot.takenBy }),
        holiday: slot.holiday,
      });
    }
  }
  return [...cells.values()];
};

/**
 * 분배 조건을 날짜 · 라인 · 교대별 계획으로 편다. 한 라인 · 한 날 · 한 교대에는 계획을 하나만 둔다(`line-day-plans.ts`) —
 * `taken`(다른 ERP W/O 계획) · `existing`(이 화면의 계획) · 앞 조건이 만든 계획이 차지한 칸은 균등 배분이 건너뛰고,
 * 일별 직접 입력이 그 칸에 수량을 넣으면 거부한다. 주야간 모두면 날마다 교대 시작 시각 순으로 칸을 채운다.
 * 표준 C/T 상한으로 다 넣지 못하면 `shortages` 에 남긴다(거부하지 않는다 — 화면이 까닭을 보이고 적용을 잠근다).
 */
export const previewSegments = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
  existing: readonly OwnedDraft[],
  calendarBySegment?: CalendarDays,
  minDate?: string,
  taken: TakenLineShifts = new Map(),
): SegmentPreview => {
  const result: SegmentPreview = { drafts: [], skipped: [], shortages: [], orders: [] };
  const lookup = new Map(targets.map((target) => [target.id, target]));
  const ownerName = ownerNameOf(targets);
  /* 계획이 찬 라인 · 날 · 교대 → 그 계획의 ERP W/O. 조건을 하나 펼 때마다 새로 만든 계획이 더해진다. */
  const occupied = takenLineShifts(
    existing.map((row) => ({ ...row, by: ownerName(row.owner) })),
    taken,
  );
  const active = segments.filter((segment) => !segment.applied);
  if (!active.length) throw new Error('새 분배 조건을 추가하거나 적용 전 조건을 입력하세요.');
  const generated = new Map<
    string,
    {
      owner: string;
      date: string;
      lineId: string;
      shiftId: string;
      quantity: number;
      source?: 'SYSTEM' | 'USER';
    }
  >();
  const allocated = new Map<string, number>();
  for (const [index, segment] of active.entries()) {
    if (minDate && (segment.start < minDate || segment.end < minDate))
      throw new Error('분배 기간은 오늘 이후 날짜로 지정하세요.');
    const target = lookup.get(segment.owner);
    if (!target) throw new Error(`조건 ${index + 1}: ERP W/O를 선택하세요.`);
    if (!target.lines.some((line) => String(line.id) === segment.lineId))
      throw new Error(`${target.label}: 생산 라인을 선택하세요.`);
    if (target.shifts?.length === 0)
      throw new Error(
        `${target.label}: 공장에 교대가 없습니다. 기준정보 관리의 교대 관리에서 교대를 먼저 등록하세요.`,
      );
    const shifts = segmentShifts(target, segment.shiftId);
    if (shifts.length === 0) throw new Error(`${target.label}: 교대를 선택하세요.`);
    if (
      target.decimalScale !== undefined &&
      (!Number.isInteger(target.decimalScale) || target.decimalScale < 0 || target.decimalScale > 6)
    )
      throw new Error(`${target.label}: 단위 소수 자릿수를 확인하세요.`);
    const calendar = calendarBySegment?.get(segment.id);
    if (segment.mode === 'equal' && target.cycleTimeUnavailable)
      throw new Error(`${target.label}: Routing의 표준 C/T를 조회한 뒤 다시 분배하세요.`);
    const limited = segment.mode === 'equal' && target.bottleneckCycleTimeSec != null;
    if (limited && segmentCycleQty(target, segment) === null)
      throw new Error(`${target.label}: 기준 수량은 0보다 큰 수로 입력해 주세요.`);
    if (limited && !calendar?.length)
      throw new Error(`${target.label}: 가동 시간 조회가 필요합니다.`);
    const multiShift = shifts.length > 1;
    const pieces: { slot: Slot; quantity: number }[] = [];
    try {
      const slots = slotsOf(target, segment, occupied, calendar);
      if (segment.mode === 'daily') {
        for (const slot of slots) {
          const quantity = amount(
            segment.daily[dailyKey(slot.date, slot.shiftId, multiShift)] || '0',
          );
          if (slot.takenBy !== undefined && quantity > 0)
            throw new Error(
              `${slot.date}에는 이 생산 라인${slot.shift ? ` ${slot.shift.name}` : ''}에 ${slot.takenBy} 계획이 이미 있습니다. 그날 수량을 0으로 두거나 생산 라인이나 교대를 바꾸세요.`,
            );
          pieces.push({ slot, quantity });
        }
      } else {
        for (const slot of slots)
          if (slot.takenBy !== undefined)
            result.skipped.push({
              owner: target.id,
              date: slot.date,
              lineId: segment.lineId,
              shiftId: slot.shiftId,
              by: slot.takenBy,
            });
        const open = slots.filter((slot) => slot.takenBy === undefined && !slot.holiday);
        if (open.length === 0)
          throw new Error(
            '기간 안에 편성 가능한 날짜가 없습니다(휴일과 이미 계획이 있는 날 제외). 분배 기간이나 생산 라인을 바꾸세요.',
          );
        if (limited) {
          /* 표준 C/T 상한 — 칸을 시간 순으로 최대 수량까지 채운다. */
          let remaining = amount(segment.quantity);
          if (remaining <= 0) throw new Error('분배 수량은 0보다 커야 합니다.');
          let capacityTotal = 0;
          for (const slot of open) {
            if (slot.capacity === undefined)
              throw new Error(`${slot.date}: 최대 수량을 확인할 수 없습니다.`);
            const headroom = Math.max(
              0,
              Math.min(Number.MAX_SAFE_INTEGER, Math.round(slot.capacity * SCALE)),
            );
            capacityTotal = add(capacityTotal, headroom);
            const quantity = Math.min(remaining, headroom);
            remaining -= quantity;
            pieces.push({ slot, quantity });
          }
          if (remaining > 0)
            result.shortages.push({
              owner: target.id,
              quantity: remaining / SCALE,
              capacity: capacityTotal / SCALE,
            });
        } else {
          const split = splitEqually(segment.quantity, open.length, target.decimalScale);
          open.forEach((slot, slotIndex) => pieces.push({ slot, quantity: split[slotIndex]! }));
        }
      }
    } catch (error) {
      throw new Error(
        `${target.label}: ${error instanceof Error ? error.message : '기간과 수량을 확인하세요.'}`,
      );
    }
    if (
      target.decimalScale !== undefined &&
      pieces.some((piece) => piece.quantity % 10 ** (6 - target.decimalScale!) !== 0)
    )
      throw new Error(
        `${target.label}: 단위 소수 ${target.decimalScale}자리 이내로 수량을 입력하세요.`,
      );
    const total = pieces.reduce((sum, piece) => add(sum, piece.quantity), 0);
    if (!total) throw new Error(`${target.label}: 날짜별 수량을 입력하세요.`);
    const next = add(allocated.get(target.id) ?? 0, total);
    if (next > amount(target.pending))
      throw new Error(
        `${target.label}: 분배 수량 합계 ${next / SCALE} ${target.unit}가 편성 대기 ${target.pending} ${target.unit}를 초과합니다.`,
      );
    allocated.set(target.id, next);
    for (const { slot, quantity } of pieces) {
      if (!quantity) continue;
      const key = JSON.stringify([target.id, slot.date, segment.lineId, slot.shiftId]);
      takeLineShift(occupied, {
        planDate: slot.date,
        plannedLineId: segment.lineId,
        plannedShiftId: slot.shiftId,
        by: ownerName(target.id),
      });
      const holidayIncluded =
        segment.includeHolidays &&
        calendar?.some((day) => day.date === slot.date && day.statusCode === 'HOLIDAY');
      generated.set(key, {
        owner: target.id,
        date: slot.date,
        lineId: segment.lineId,
        shiftId: slot.shiftId,
        quantity,
        ...(calendarBySegment
          ? {
              source:
                segment.mode === 'daily' || holidayIncluded
                  ? ('USER' as const)
                  : ('SYSTEM' as const),
            }
          : {}),
      });
    }
  }
  for (const row of generated.values())
    result.drafts.push({
      owner: row.owner,
      planDate: row.date,
      plannedLineId: row.lineId,
      plannedShiftId: row.shiftId,
      plannedQty: String(row.quantity / SCALE),
      ...(row.source ? { planDateSourceCode: row.source } : {}),
    });
  result.orders = targets.map((target) => ({
    id: target.id,
    label: target.label,
    unit: target.unit,
    added: (allocated.get(target.id) ?? 0) / SCALE,
    pending: (amount(target.pending) - (allocated.get(target.id) ?? 0)) / SCALE,
  }));
  result.drafts.sort(
    (a, b) =>
      a.owner.localeCompare(b.owner) ||
      a.planDate.localeCompare(b.planDate) ||
      a.plannedLineId.localeCompare(b.plannedLineId) ||
      a.plannedShiftId.localeCompare(b.plannedShiftId),
  );
  return result;
};
