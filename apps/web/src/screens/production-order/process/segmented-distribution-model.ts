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
  bottleneckCycleTimeSec?: number | null;
  cycleTimeUnavailable?: boolean;
  lines: readonly PlanLine[];
  /**
   * 그 공장의 활성 교대(시작 시각 순). 주면 조건마다 교대를 하나 골라야 한다(사용자 결정 2026-12-02). 모르면(공장 미상 ·
   * 받는 중) 주지 않는다 — 교대 없이 하루 전체로 본다.
   */
  shifts?: readonly PlanShift[];
}
export interface DistributionSegment {
  id: string;
  owner: string;
  start: string;
  end: string;
  lineId: string;
  /** 교대 — 조건마다 하나(사용자 결정 2026-12-02). */
  shiftId: string;
  mode: 'equal' | 'daily';
  quantity: string;
  daily: Record<string, string>;
  applied?: boolean;
  includeHolidays?: boolean;
}
export interface OwnedDraft extends ScheduledDraft {
  owner: string;
}
/** 균등 배분이 건너뛴 날 — 그 라인 · 교대에 이미 계획이 있었다(`by` 는 그 계획의 ERP W/O). */
export interface SkippedLineDay {
  owner: string;
  date: string;
  lineId: string;
  shiftId: string;
  by: string;
}
export interface SegmentPreview {
  drafts: OwnedDraft[];
  skipped: SkippedLineDay[];
  orders: { id: string; label: string; unit: string; added: number; pending: number }[];
  totals: {
    date: string;
    lineId: string;
    lineLabel: string;
    unit: string;
    existing: number;
    added: number;
  }[];
  warnings: string[];
}
export const bottleneckCycleTime = (times: readonly (number | null | undefined)[]) => {
  if (!times.length || times.some((time) => time == null || !Number.isFinite(time) || time <= 0))
    return null;
  return Math.max(...times.map((time) => time!));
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
  const total = amount(segment.quantity);
  if (total <= 0) throw new Error('분배 수량은 0보다 커야 합니다.');
  const trimmed = segment.quantity.trim().replace(/0+$/, '');
  const precision =
    decimalScale ?? (segment.quantity.includes('.') ? (trimmed.split('.')[1]?.length ?? 0) : 0);
  if (!Number.isInteger(precision) || precision < 0 || precision > 6)
    throw new Error('단위 소수 자릿수를 확인하세요.');
  const step = 10 ** (6 - precision);
  if (total % step !== 0) throw new Error(`수량은 단위 소수 ${precision}자리 이내로 입력하세요.`);
  const units = Math.round(total / step);
  const base = Math.floor(units / dates.length),
    remainder = units % dates.length;
  return dates.map((date, index) => ({
    date,
    quantity: String(((base + (index < remainder ? 1 : 0)) * step) / SCALE),
  }));
};

/**
 * 분배 조건을 날짜 · 라인 · 교대별 계획으로 편다. 한 라인 · 한 날 · 한 교대에는 계획을 하나만 둔다(`line-day-plans.ts`) —
 * `taken`(다른 ERP W/O 계획) · `existing`(이 화면의 계획) · 앞 조건이 만든 계획이 차지한 날은 균등 배분이 건너뛰고,
 * 일별 직접 입력이 그날에 수량을 넣으면 거부한다.
 */
export const previewSegments = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
  existing: readonly OwnedDraft[],
  calendarBySegment?: ReadonlyMap<
    string,
    readonly { date: string; statusCode: string; capacityQty?: number }[]
  >,
  minDate?: string,
  taken: TakenLineShifts = new Map(),
): SegmentPreview => {
  const result: SegmentPreview = { drafts: [], skipped: [], orders: [], totals: [], warnings: [] };
  const lookup = new Map(targets.map((target) => [target.id, target]));
  const ownerName = (owner: string) => {
    const target = lookup.get(owner);
    return target?.orderNo ?? target?.label ?? owner;
  };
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
    const shift = target.shifts?.find((item) => String(item.id) === segment.shiftId);
    if (target.shifts !== undefined && shift === undefined)
      throw new Error(`${target.label}: 교대를 선택하세요.`);
    const shiftId = shift === undefined ? WHOLE_DAY : segment.shiftId;
    if (
      target.decimalScale !== undefined &&
      (!Number.isInteger(target.decimalScale) || target.decimalScale < 0 || target.decimalScale > 6)
    )
      throw new Error(`${target.label}: 단위 소수 자릿수를 확인하세요.`);
    const calendar = calendarBySegment?.get(segment.id);
    if (segment.mode === 'equal' && target.cycleTimeUnavailable)
      throw new Error(`${target.label}: Routing의 표준 C/T를 조회한 뒤 다시 분배하세요.`);
    const limited = segment.mode === 'equal' && target.bottleneckCycleTimeSec != null;
    if (limited && !calendar?.length)
      throw new Error(`${target.label}: 가동 시간 조회가 필요합니다.`);
    const takenBy = (date: string) => lineShiftTakenBy(occupied, date, segment.lineId, shiftId);
    let pieces: ReturnType<typeof expandSegment>;
    try {
      const dates = segmentDates(segment.start, segment.end);
      if (segment.mode === 'daily') {
        const clash = dates.find(
          (date) => takenBy(date) !== undefined && amount(segment.daily[date] || '0') > 0,
        );
        if (clash)
          throw new Error(
            `${clash}에는 이 생산 라인${shift ? ` ${shift.name}` : ''}에 ${takenBy(clash)} 계획이 이미 있습니다. 그날 수량을 0으로 두거나 생산 라인이나 교대를 바꾸세요.`,
          );
      } else
        for (const date of dates) {
          const by = takenBy(date);
          if (by !== undefined)
            result.skipped.push({ owner: target.id, date, lineId: segment.lineId, shiftId, by });
        }
      pieces = expandSegment(
        segment,
        target.decimalScale,
        new Set([
          ...(segment.includeHolidays
            ? []
            : (calendarBySegment
                ?.get(segment.id)
                ?.filter((day) => day.statusCode === 'HOLIDAY')
                .map((day) => day.date) ?? [])),
          ...dates.filter((date) => takenBy(date) !== undefined),
        ]),
      );
    } catch (error) {
      throw new Error(
        `${target.label}: ${error instanceof Error ? error.message : '기간과 수량을 확인하세요.'}`,
      );
    }
    if (limited) {
      let remaining = amount(segment.quantity);
      const capacityByDate = new Map(calendar!.map((day) => [day.date, day.capacityQty]));
      pieces = pieces.map(({ date }) => {
        const capacity = capacityByDate.get(date);
        if (capacity === undefined)
          throw new Error(`${target.label} / ${date}: 최대 수량을 확인할 수 없습니다.`);
        /*
         * 계획이 있는 날은 이미 건너뛰었으니 그날 상한을 통째로 쓴다. 교대를 고르면 그 교대 시간만큼만 만든다
         * (가동하지 않는 날 — 상한 0 — 은 그대로 0).
         */
        const limit =
          shift === undefined || capacity === 0
            ? capacity
            : Math.floor(
                (shiftSeconds(shift) / target.bottleneckCycleTimeSec!) *
                  10 ** (target.decimalScale ?? 6),
              ) /
              10 ** (target.decimalScale ?? 6);
        const headroom = Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(limit * SCALE)));
        const quantity = Math.min(remaining, headroom);
        remaining -= quantity;
        return { date, quantity: String(quantity / SCALE) };
      });
      if (remaining > 0) {
        throw new Error(
          `${target.label}: 기간 내 가동 시간이 부족해 ${remaining / SCALE} ${target.unit}를 배정할 수 없습니다. 분배 기간을 연장하세요.`,
        );
      }
    }
    if (
      target.decimalScale !== undefined &&
      pieces.some((piece) => amount(piece.quantity) % 10 ** (6 - target.decimalScale!) !== 0)
    )
      throw new Error(
        `${target.label}: 단위 소수 ${target.decimalScale}자리 이내로 수량을 입력하세요.`,
      );
    const total = pieces.reduce((sum, piece) => add(sum, amount(piece.quantity)), 0);
    if (!total) throw new Error(`${target.label}: 날짜별 수량을 입력하세요.`);
    const next = add(allocated.get(target.id) ?? 0, total);
    if (next > amount(target.pending))
      throw new Error(
        `${target.label}: 분배 수량 합계 ${next / SCALE} ${target.unit}가 편성 대기 ${target.pending} ${target.unit}를 초과합니다.`,
      );
    allocated.set(target.id, next);
    for (const piece of pieces) {
      const qty = amount(piece.quantity);
      if (!qty) continue;
      const key = JSON.stringify([target.id, piece.date, segment.lineId, shiftId]);
      takeLineShift(occupied, {
        planDate: piece.date,
        plannedLineId: segment.lineId,
        plannedShiftId: shiftId,
        by: ownerName(target.id),
      });
      generated.set(key, {
        owner: target.id,
        date: piece.date,
        lineId: segment.lineId,
        shiftId,
        quantity: qty,
        ...(calendarBySegment
          ? {
              source:
                segment.mode === 'daily' ||
                (segment.includeHolidays &&
                  calendarBySegment
                    ?.get(segment.id)
                    ?.some((day) => day.date === piece.date && day.statusCode === 'HOLIDAY'))
                  ? ('USER' as const)
                  : ('SYSTEM' as const),
            }
          : {}),
      });
    }
  }
  const totals = new Map<
    string,
    {
      date: string;
      lineId: string;
      lineLabel: string;
      unit: string;
      existing: number;
      added: number;
    }
  >();
  for (const row of generated.values()) {
    const target = lookup.get(row.owner)!;
    result.drafts.push({
      owner: row.owner,
      planDate: row.date,
      plannedLineId: row.lineId,
      plannedShiftId: row.shiftId,
      plannedQty: String(row.quantity / SCALE),
      ...(row.source ? { planDateSourceCode: row.source } : {}),
    });
    const totalKey = JSON.stringify([row.date, row.lineId, target.unit]);
    const cell = totals.get(totalKey) ?? {
      date: row.date,
      lineId: row.lineId,
      lineLabel: target.lines.find((line) => String(line.id) === row.lineId)?.name ?? row.lineId,
      unit: target.unit,
      existing: 0,
      added: 0,
    };
    cell.added = add(cell.added, row.quantity);
    totals.set(totalKey, cell);
  }
  for (const row of existing) {
    const target = lookup.get(row.owner);
    if (!target) continue;
    const key = JSON.stringify([row.planDate, row.plannedLineId, target.unit]);
    const cell = totals.get(key);
    if (cell) cell.existing = add(cell.existing, amount(row.plannedQty));
  }
  result.totals = [...totals.values()]
    .sort((a, b) => a.date.localeCompare(b.date) || a.lineId.localeCompare(b.lineId))
    .map((row) => ({ ...row, added: row.added / SCALE, existing: row.existing / SCALE }));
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
  result.warnings = [...new Set(result.warnings)];
  return result;
};
