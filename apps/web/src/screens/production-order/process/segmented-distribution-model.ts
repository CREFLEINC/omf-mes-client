import { messages } from '@omf-mes/i18n';
import {
  WHOLE_DAY,
  lineDayKey,
  lineShiftTakenBy,
  takeLineShift,
  takenLineShifts,
  type TakenLineShifts,
} from './line-day-plans';
import { shiftSeconds, type PlanShift } from './plan-shifts';
import { shiftPlanDate } from './plan-view-model';
import type { PlanLine } from './plan-step';
import { floorToLot, lotStep, splitByLot } from './lot-multiple';

const t = messages.erpWoDistribution.model;

export interface ScheduledDraft {
  planDateSourceCode?: 'SYSTEM' | 'USER';
  planDate: string;
  plannedLineId: string;
  plannedShiftId: string;
  plannedQty: string;
}

export interface CycleOperation {
  seconds: number;
  moldRequired: boolean;
}

export interface DistributionTarget {
  plantId?: number | null;
  id: string;
  label: string;
  orderNo?: string;
  itemId?: number;
  itemCode?: string;
  itemName?: string;
  availableQty?: number;
  unit: string;
  pending: number;
  startDate?: string;
  lineId?: string;
  decimalScale?: number;
  lotSize?: number | null;
  bottleneckCycleTimeSec?: number | null;
  cycleQty?: number;
  cycleOperations?: readonly CycleOperation[];
  cycleTimeUnavailable?: boolean;
  processIds?: readonly number[];
  lines: readonly PlanLine[];
  shifts?: readonly PlanShift[];
}

export const ALL_SHIFTS = '*';

export interface DistributionSegment {
  id: string;
  owner: string;
  start: string;
  end: string;
  lineId: string;
  shiftId: string;
  mode: 'equal' | 'daily';
  quantity: string;
  daily: Record<string, string>;
  applied?: boolean;
  includeHolidays?: boolean;
  cycleQty?: string;
  moldChangeMinutes?: string;
  purgeMinutes?: string;
}
export interface OwnedDraft extends ScheduledDraft {
  owner: string;
}
export interface SkippedLineDay {
  owner: string;
  date: string;
  lineId: string;
  shiftId: string;
  by: string;
}
export interface CapacityShortage {
  owner: string;
  lineId: string;
  quantity: number;
  capacity: number;
  byLot?: boolean;
}
export interface CellChangeover {
  purge: boolean;
  moldChange: boolean;
  seconds: number;
}
export interface DistributionCell {
  date: string;
  lineId: string;
  shiftId: string;
  capacity?: number;
  changeover?: CellChangeover;
  takenBy?: string;
  holiday: boolean;
}
export interface SegmentPreview {
  drafts: OwnedDraft[];
  skipped: SkippedLineDay[];
  shortages: CapacityShortage[];
  orders: { id: string; label: string; unit: string; added: number; pending: number }[];
  cells: DistributionCell[];
}
export interface CalendarDay {
  date: string;
  statusCode: string;
  capacityQty?: number;
  shifts?: readonly { shiftId: number; availableSeconds: number; capacityQty?: number }[];
}
export type CalendarDays = ReadonlyMap<string, readonly CalendarDay[]>;

export const isRestDay = (date: string, day: CalendarDay | undefined) =>
  day?.statusCode === 'HOLIDAY' ||
  (day?.statusCode === 'UNDETERMINED' && new Date(`${date}T00:00:00Z`).getUTCDay() === 0);

export const DEFAULT_CHANGEOVER_SECONDS = 3600;

export interface LineChangeover {
  moldId: number | null;
  cavityCount: number | null;
  activeCavityCount: number | null;
  moldChangeSeconds: number | null;
  purgeSeconds: number | null;
}
export interface LineContext {
  changeovers: ReadonlyMap<number, LineChangeover>;
  lastPlanBefore: {
    planDate: string;
    shiftId: string;
    itemId: number;
    moldId: number | null;
  } | null;
}
export type LineShiftItems = ReadonlyMap<string, ReadonlyMap<string, number>>;
export interface PreviewContext {
  lines?: ReadonlyMap<string, LineContext>;
  takenItems?: LineShiftItems;
}

export interface StandardCycle {
  seconds: number;
  qty: number;
}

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

export const cycleOperationsOf = (
  operations: readonly { standardCycleTimeSec?: number | null; moldRequired?: boolean }[],
): CycleOperation[] | undefined =>
  operations.length > 0 &&
  operations.every(
    (operation) =>
      operation.standardCycleTimeSec != null &&
      Number.isFinite(operation.standardCycleTimeSec) &&
      operation.standardCycleTimeSec > 0,
  )
    ? operations.map((operation) => ({
        seconds: operation.standardCycleTimeSec!,
        moldRequired: operation.moldRequired ?? false,
      }))
    : undefined;

export const baseCycle = (
  target: Pick<DistributionTarget, 'cycleOperations' | 'bottleneckCycleTimeSec' | 'cycleQty'>,
  activeCavityCount: number | null | undefined,
): StandardCycle | null => {
  if (target.cycleOperations?.length)
    return bottleneckCycle(
      target.cycleOperations.map((operation) => ({
        standardCycleTimeSec: operation.seconds,
        standardCycleQty: operation.moldRequired ? (activeCavityCount ?? 1) : 1,
      })),
    );
  return target.bottleneckCycleTimeSec == null
    ? null
    : { seconds: target.bottleneckCycleTimeSec, qty: target.cycleQty ?? 1 };
};

export const cycleFromMold = (
  target: Pick<DistributionTarget, 'cycleOperations'>,
  activeCavityCount: number | null | undefined,
): boolean => {
  const operations = target.cycleOperations ?? [];
  const cycle = baseCycle({ cycleOperations: operations }, activeCavityCount);
  return (
    cycle !== null &&
    operations.some(
      (operation) =>
        operation.moldRequired &&
        operation.seconds === cycle.seconds &&
        (activeCavityCount ?? 1) === cycle.qty,
    )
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
    throw new Error(t.qtyFormat);
  return scaled;
};
const add = (a: number, b: number) => {
  if (!Number.isSafeInteger(a + b)) throw new Error(t.sumOverflow);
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
    throw new Error(t.checkDates);
  const dates: string[] = [];
  for (let date = start; date <= end; date = shiftPlanDate(date, 1)) {
    if (dates.length >= 366) throw new Error(t.maxDays);
    dates.push(date);
  }
  return dates;
};

const splitEqually = (
  quantity: string,
  count: number,
  decimalScale?: number,
  lotSize?: number | null,
): number[] => {
  const total = amount(quantity);
  if (total <= 0) throw new Error(t.qtyPositive);
  const trimmed = quantity.trim().replace(/0+$/, '');
  const precision =
    decimalScale ?? (quantity.includes('.') ? (trimmed.split('.')[1]?.length ?? 0) : 0);
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) throw new Error(t.checkScale);
  const step = 10 ** (6 - precision);
  if (total % step !== 0) throw new Error(t.qtyScale(precision));
  const lot = lotStep(lotSize, precision);
  if (lot > 0) return splitByLot(total, count, lot);
  const units = Math.round(total / step);
  const base = Math.floor(units / count),
    remainder = units % count;
  return Array.from({ length: count }, (_, index) => (base + (index < remainder ? 1 : 0)) * step);
};

export const expandSegment = (
  segment: DistributionSegment,
  decimalScale?: number,
  excludedDates: ReadonlySet<string> = new Set(),
): { date: string; quantity: string }[] => {
  const dates = segmentDates(segment.start, segment.end).filter(
    (date) => segment.mode === 'daily' || !excludedDates.has(date),
  );
  if (dates.length === 0) throw new Error(t.noDates);
  if (segment.mode === 'daily')
    return dates.map((date) => ({
      date,
      quantity: String(amount(segment.daily[date] || '0') / SCALE),
    }));
  const pieces = splitEqually(segment.quantity, dates.length, decimalScale);
  return dates.map((date, index) => ({ date, quantity: String(pieces[index]! / SCALE) }));
};

const byStartTime = (a: PlanShift, b: PlanShift) => a.startTime.localeCompare(b.startTime);

export const segmentShifts = (
  target: Pick<DistributionTarget, 'shifts'>,
  shiftId: string,
): (PlanShift | undefined)[] => {
  if (target.shifts === undefined) return [undefined];
  if (shiftId === ALL_SHIFTS) return [...target.shifts].sort(byStartTime);
  const shift = target.shifts.find((item) => String(item.id) === shiftId);
  return shift === undefined ? [] : [shift];
};

export const dailyKey = (date: string, shiftId: string, multiShift: boolean): string =>
  multiShift ? `${date}@${shiftId}` : date;

export const segmentCycleQty = (
  baseQty: number,
  segment: Pick<DistributionSegment, 'cycleQty'>,
): number | null => {
  const text = segment.cycleQty?.trim() ?? '';
  if (text === '') return baseQty;
  const value = Number(text);
  return /^\d+(?:\.\d{1,6})?$/.test(text) && value > 0 ? value : null;
};

export const segmentCycle = (
  target: DistributionTarget,
  segment: DistributionSegment,
  context?: LineContext,
): StandardCycle | null => {
  const cavity =
    target.itemId === undefined
      ? undefined
      : context?.changeovers.get(target.itemId)?.activeCavityCount;
  const base = baseCycle(target, cavity);
  if (base === null) return null;
  return { seconds: base.seconds, qty: segmentCycleQty(base.qty, segment) ?? base.qty };
};

export const changeoverMinutesValid = (text: string | undefined): boolean => {
  const value = text?.trim() ?? '';
  return value === '' || (/^\d+$/.test(value) && Number(value) <= 1440);
};

const overrideSeconds = (text: string | undefined, base: number | null): number | null => {
  const value = text?.trim() ?? '';
  return value === '' || !changeoverMinutesValid(value) ? base : Number(value) * 60;
};

export const segmentLineContext = (
  target: Pick<DistributionTarget, 'itemId'>,
  segment: Pick<DistributionSegment, 'moldChangeMinutes' | 'purgeMinutes'>,
  context: LineContext | undefined,
): LineContext | undefined => {
  const touched = [segment.moldChangeMinutes, segment.purgeMinutes].some(
    (text) => (text?.trim() ?? '') !== '' && changeoverMinutesValid(text),
  );
  if (target.itemId === undefined || !touched) return context;
  const own = context?.changeovers.get(target.itemId);
  const changeovers = new Map(context?.changeovers ?? []);
  changeovers.set(target.itemId, {
    moldId: own?.moldId ?? null,
    cavityCount: own?.cavityCount ?? null,
    activeCavityCount: own?.activeCavityCount ?? null,
    moldChangeSeconds: overrideSeconds(segment.moldChangeMinutes, own?.moldChangeSeconds ?? null),
    purgeSeconds: overrideSeconds(segment.purgeMinutes, own?.purgeSeconds ?? null),
  });
  return { changeovers, lastPlanBefore: context?.lastPlanBefore ?? null };
};

interface Occupant {
  startAt: number;
  endAt: number;
  itemId: number | undefined;
  moldId?: number | null;
}

const DAY_SECONDS = 86_400;

const clockSeconds = (time: string): number => {
  const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number);
  return hour * 3600 + minute * 60 + second;
};

const shiftSpanOf = (shifts: readonly PlanShift[] | undefined) => {
  const byId = new Map((shifts ?? []).map((shift) => [String(shift.id), shift]));
  return (date: string, shiftId: string): { startAt: number; endAt: number } => {
    const dayStart = Date.parse(`${date}T00:00:00Z`) / 1000;
    const shift = byId.get(shiftId);
    if (shift === undefined) return { startAt: dayStart, endAt: dayStart + DAY_SECONDS };
    const startAt = dayStart + clockSeconds(shift.startTime);
    return { startAt, endAt: startAt + shiftSeconds(shift) };
  };
};

class LineTimeline {
  private readonly lines = new Map<string, Occupant[]>();
  add(lineId: string, occupant: Occupant) {
    const list = this.lines.get(lineId) ?? [];
    list.push(occupant);
    this.lines.set(lineId, list);
  }
  before(lineId: string, startAt: number): Occupant | undefined {
    let best: Occupant | undefined;
    for (const occupant of this.lines.get(lineId) ?? []) {
      if (occupant.startAt >= startAt) continue;
      if (
        best === undefined ||
        occupant.startAt > best.startAt ||
        (occupant.startAt === best.startAt && occupant.endAt > best.endAt)
      )
        best = occupant;
    }
    return best;
  }
}

const previousOf = (
  timeline: LineTimeline,
  lineId: string,
  slot: { startAt: number },
  context: LineContext | undefined,
  spanOf: ReturnType<typeof shiftSpanOf>,
): Occupant | undefined => {
  const last = context?.lastPlanBefore ?? null;
  return (
    timeline.before(lineId, slot.startAt) ??
    (last === null
      ? undefined
      : {
          ...spanOf(last.planDate, last.shiftId),
          itemId: last.itemId,
          moldId: last.moldId,
        })
  );
};

const lineStoppedBefore = (slot: { startAt: number }, prev: Occupant | undefined) =>
  prev === undefined || prev.endAt < slot.startAt;

const changeoverAt = (
  itemId: number | undefined,
  context: LineContext | undefined,
  prev: Occupant | undefined,
  lineStopped: boolean,
): { change: CellChangeover; seconds: number } | undefined => {
  if (itemId === undefined || context === undefined) return undefined;
  const own = context.changeovers.get(itemId);
  if (own === undefined) return undefined;
  const moldOf = (occupant: Occupant) =>
    occupant.moldId !== undefined
      ? occupant.moldId
      : occupant.itemId === undefined
        ? undefined
        : context.changeovers.get(occupant.itemId)?.moldId;
  const itemChanged = prev !== undefined && prev.itemId !== itemId;
  const prevMold = prev === undefined ? undefined : moldOf(prev);
  const purge = (own.purgeSeconds ?? 0) > 0 && (lineStopped || itemChanged);
  const moldChange =
    (own.moldChangeSeconds ?? 0) > 0 &&
    itemChanged &&
    (prevMold === undefined || prevMold !== own.moldId);
  if (!purge && !moldChange) return undefined;
  const seconds =
    (purge ? (own.purgeSeconds ?? 0) : 0) + (moldChange ? (own.moldChangeSeconds ?? 0) : 0);
  return { change: { purge, moldChange, seconds }, seconds };
};

interface Slot {
  date: string;
  shift: PlanShift | undefined;
  shiftId: string;
  startAt: number;
  endAt: number;
  takenBy: string | undefined;
  holiday: boolean;
  availableSeconds: number | undefined;
  dayCapacity: number | undefined;
}

const slotsOf = (
  target: DistributionTarget,
  segment: DistributionSegment,
  occupied: TakenLineShifts,
  days: readonly CalendarDay[] | undefined,
): Slot[] => {
  const byDate = new Map((days ?? []).map((day) => [day.date, day]));
  const shifts = segmentShifts(target, segment.shiftId);
  const spanOf = shiftSpanOf(target.shifts);
  return segmentDates(segment.start, segment.end).flatMap((date) =>
    shifts.map((shift) => {
      const shiftId = shift === undefined ? WHOLE_DAY : String(shift.id);
      const day = byDate.get(date);
      const perShift =
        shift === undefined ? undefined : day?.shifts?.find((item) => item.shiftId === shift.id);
      return {
        date,
        shift,
        shiftId,
        ...spanOf(date, shiftId),
        takenBy: lineShiftTakenBy(occupied, date, segment.lineId, shiftId),
        holiday: !segment.includeHolidays && isRestDay(date, day),
        availableSeconds:
          day === undefined
            ? undefined
            : perShift !== undefined
              ? perShift.availableSeconds
              : shift !== undefined && day.capacityQty !== 0
                ? shiftSeconds(shift)
                : undefined,
        dayCapacity: day?.capacityQty,
      };
    }),
  );
};

const slotCapacity = (
  target: DistributionTarget,
  slot: Slot,
  cycle: StandardCycle | null,
  changeoverSeconds: number,
): number | undefined => {
  if (cycle === null) return undefined;
  const scale = 10 ** (target.decimalScale ?? 6);
  if (slot.availableSeconds === undefined) {
    if (slot.dayCapacity === undefined) return undefined;
    return Math.floor(slot.dayCapacity * cycle.qty * scale + 1e-9) / scale;
  }
  const seconds = Math.max(0, slot.availableSeconds - changeoverSeconds);
  return Math.floor((seconds * cycle.qty * scale) / cycle.seconds + 1e-9) / scale;
};

const ownerNameOf = (targets: readonly DistributionTarget[]) => {
  const lookup = new Map(targets.map((target) => [target.id, target]));
  return (owner: string) => {
    const target = lookup.get(owner);
    return target?.orderNo ?? target?.label ?? owner;
  };
};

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

const baseTimeline = (
  targets: readonly DistributionTarget[],
  existing: readonly OwnedDraft[],
  taken: TakenLineShifts,
  takenItems: LineShiftItems | undefined,
) => {
  const timeline = new LineTimeline();
  const lookup = new Map(targets.map((target) => [target.id, target]));
  const spanOf = shiftSpanOf(targets.find((target) => target.shifts)?.shifts);
  for (const [key, day] of taken) {
    const [date, lineId] = key.split('|') as [string, string];
    for (const shiftId of day.keys())
      timeline.add(lineId, {
        ...spanOf(date, shiftId),
        itemId: takenItems?.get(key)?.get(shiftId),
      });
  }
  for (const row of existing)
    if (row.planDate && row.plannedLineId)
      timeline.add(row.plannedLineId, {
        ...spanOf(row.planDate, row.plannedShiftId),
        itemId: lookup.get(row.owner)?.itemId,
      });
  return timeline;
};

const cellsOf = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
  occupied: TakenLineShifts,
  calendarBySegment: CalendarDays | undefined,
  timeline: LineTimeline,
  context: PreviewContext | undefined,
): DistributionCell[] => {
  const planned: { segment: DistributionSegment; target: DistributionTarget; slots: Slot[] }[] = [];
  const openSlots = new Map<string, Slot[]>();
  const reachedByOpenSlot = (lineId: string, slot: Slot) =>
    [slot.date, shiftPlanDate(slot.date, -1)].some((date) =>
      openSlots
        .get(lineDayKey(date, lineId))
        ?.some((open) => open.startAt < slot.startAt && open.endAt >= slot.startAt),
    );
  for (const segment of segments) {
    if (segment.applied) continue;
    const target = targets.find((item) => item.id === segment.owner);
    if (target === undefined || !segmentReady(target, segment)) continue;
    let slots: Slot[];
    try {
      slots = slotsOf(target, segment, occupied, calendarBySegment?.get(segment.id));
    } catch {
      continue;
    }
    planned.push({ segment, target, slots });
    for (const slot of slots) {
      if (slot.takenBy !== undefined || slot.holiday) continue;
      const key = lineDayKey(slot.date, segment.lineId);
      openSlots.set(key, [...(openSlots.get(key) ?? []), slot]);
    }
  }
  const cells = new Map<string, DistributionCell>();
  for (const { segment, target, slots } of planned) {
    const lineContext = segmentLineContext(target, segment, context?.lines?.get(segment.id));
    const cycle = segmentCycle(target, segment, lineContext);
    const spanOf = shiftSpanOf(target.shifts);
    for (const slot of slots) {
      const key = JSON.stringify([slot.date, segment.lineId, slot.shiftId]);
      if (cells.has(key)) continue;
      const prev = previousOf(timeline, segment.lineId, slot, lineContext, spanOf);
      const stopped = lineStoppedBefore(slot, prev);
      const change =
        slot.availableSeconds === undefined || (stopped && reachedByOpenSlot(segment.lineId, slot))
          ? undefined
          : changeoverAt(target.itemId, lineContext, prev, stopped);
      const capacity = slotCapacity(target, slot, cycle, change?.seconds ?? 0);
      cells.set(key, {
        date: slot.date,
        lineId: segment.lineId,
        shiftId: slot.shiftId,
        ...(capacity === undefined ? {} : { capacity }),
        ...(change === undefined || cycle === null ? {} : { changeover: change.change }),
        ...(slot.takenBy === undefined ? {} : { takenBy: slot.takenBy }),
        holiday: slot.holiday,
      });
    }
  }
  return [...cells.values()];
};

export const distributionCells = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
  existing: readonly OwnedDraft[],
  calendarBySegment: CalendarDays | undefined,
  taken: TakenLineShifts = new Map(),
  context?: PreviewContext,
): DistributionCell[] => {
  const ownerName = ownerNameOf(targets);
  const occupied = takenLineShifts(
    existing.map((row) => ({ ...row, by: ownerName(row.owner) })),
    taken,
  );
  return cellsOf(
    targets,
    segments,
    occupied,
    calendarBySegment,
    baseTimeline(targets, existing, taken, context?.takenItems),
    context,
  );
};

export const previewSegments = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
  existing: readonly OwnedDraft[],
  calendarBySegment?: CalendarDays,
  minDate?: string,
  taken: TakenLineShifts = new Map(),
  context?: PreviewContext,
): SegmentPreview => {
  const result: SegmentPreview = {
    drafts: [],
    skipped: [],
    shortages: [],
    orders: [],
    cells: [],
  };
  const lookup = new Map(targets.map((target) => [target.id, target]));
  const ownerName = ownerNameOf(targets);
  const occupied = takenLineShifts(
    existing.map((row) => ({ ...row, by: ownerName(row.owner) })),
    taken,
  );
  const timeline = baseTimeline(targets, existing, taken, context?.takenItems);
  const active = segments.filter((segment) => !segment.applied);
  if (!active.length) throw new Error(t.noActive);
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
      throw new Error(t.pastPeriod);
    const target = lookup.get(segment.owner);
    if (!target) throw new Error(t.pickOrder(index + 1));
    if (!target.lines.some((line) => String(line.id) === segment.lineId))
      throw new Error(t.pickLine(target.label));
    if (target.shifts?.length === 0) throw new Error(t.noShifts(target.label));
    const shifts = segmentShifts(target, segment.shiftId);
    if (shifts.length === 0) throw new Error(t.pickShift(target.label));
    if (
      target.decimalScale !== undefined &&
      (!Number.isInteger(target.decimalScale) || target.decimalScale < 0 || target.decimalScale > 6)
    )
      throw new Error(t.checkScaleOf(target.label));
    const calendar = calendarBySegment?.get(segment.id);
    if (segment.mode === 'equal' && target.cycleTimeUnavailable)
      throw new Error(t.cycleUnavailable(target.label));
    const lineContext = segmentLineContext(target, segment, context?.lines?.get(segment.id));
    const cycle = segmentCycle(target, segment, lineContext);
    const limited = segment.mode === 'equal' && cycle !== null;
    if (limited) {
      if (
        !changeoverMinutesValid(segment.moldChangeMinutes) ||
        !changeoverMinutesValid(segment.purgeMinutes)
      )
        throw new Error(t.changeoverRange(target.label));
      const cavity =
        target.itemId === undefined
          ? undefined
          : lineContext?.changeovers.get(target.itemId)?.activeCavityCount;
      if (segmentCycleQty(baseCycle(target, cavity)?.qty ?? 1, segment) === null)
        throw new Error(t.cycleQtyPositive(target.label));
    }
    if (limited && !calendar?.length) throw new Error(t.calendarNeeded(target.label));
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
              t.takenSlot(slot.date, slot.shift ? ` ${slot.shift.name}` : '', slot.takenBy),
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
        if (open.length === 0) throw new Error(t.noDates);
        if (limited) {
          let remaining = amount(segment.quantity);
          if (remaining <= 0) throw new Error(t.qtyPositive);
          let capacityTotal = 0;
          const lot = lotStep(target.lotSize, target.decimalScale);
          const spares: { piece: { slot: Slot; quantity: number }; spare: number }[] = [];
          const spanOf = shiftSpanOf(target.shifts);
          for (const slot of open) {
            const prev = previousOf(timeline, segment.lineId, slot, lineContext, spanOf);
            const change =
              slot.availableSeconds === undefined
                ? undefined
                : changeoverAt(target.itemId, lineContext, prev, lineStoppedBefore(slot, prev));
            const capacity = slotCapacity(target, slot, cycle, change?.seconds ?? 0);
            if (capacity === undefined) throw new Error(t.capacityUnknown(slot.date));
            const headroom = Math.max(
              0,
              Math.min(Number.MAX_SAFE_INTEGER, Math.round(capacity * SCALE)),
            );
            capacityTotal = add(capacityTotal, floorToLot(headroom, lot));
            const quantity = floorToLot(Math.min(remaining, headroom), lot);
            remaining -= quantity;
            const piece = { slot, quantity };
            pieces.push(piece);
            spares.push({ piece, spare: headroom - quantity });
            if (quantity > 0)
              timeline.add(segment.lineId, {
                startAt: slot.startAt,
                endAt: slot.endAt,
                itemId: target.itemId,
              });
          }
          const roomy = [...spares]
            .reverse()
            .find(({ spare }) => remaining > 0 && spare >= remaining);
          if (roomy) {
            roomy.piece.quantity += remaining;
            remaining = 0;
          }
          if (remaining > 0)
            result.shortages.push({
              owner: target.id,
              lineId: segment.lineId,
              quantity: remaining / SCALE,
              capacity: capacityTotal / SCALE,
              ...(lot > 0 ? { byLot: true } : {}),
            });
        } else {
          const split = splitEqually(
            segment.quantity,
            open.length,
            target.decimalScale,
            target.lotSize,
          );
          open.forEach((slot, slotIndex) => pieces.push({ slot, quantity: split[slotIndex]! }));
        }
      }
    } catch (error) {
      throw new Error(
        t.withLabel(target.label, error instanceof Error ? error.message : t.checkPeriodQty),
      );
    }
    if (
      target.decimalScale !== undefined &&
      pieces.some((piece) => piece.quantity % 10 ** (6 - target.decimalScale!) !== 0)
    )
      throw new Error(t.qtyScaleOf(target.label, target.decimalScale));
    const total = pieces.reduce((sum, piece) => add(sum, piece.quantity), 0);
    if (!total) throw new Error(t.dailyQty(target.label));
    const next = add(allocated.get(target.id) ?? 0, total);
    if (next > amount(target.pending))
      throw new Error(
        t.overPending(target.label, String(next / SCALE), String(target.pending), target.unit),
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
      if (!limited)
        timeline.add(segment.lineId, {
          startAt: slot.startAt,
          endAt: slot.endAt,
          itemId: target.itemId,
        });
      const holidayIncluded =
        segment.includeHolidays &&
        isRestDay(
          slot.date,
          calendar?.find((day) => day.date === slot.date),
        );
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
  const baseOccupied = takenLineShifts(
    existing.map((row) => ({ ...row, by: ownerName(row.owner) })),
    taken,
  );
  result.cells = cellsOf(targets, segments, baseOccupied, calendarBySegment, timeline, context);
  return result;
};

export const lineShiftItems = (
  plans: readonly {
    planDate: string;
    plannedLineId: string;
    plannedShiftId: string;
    itemId: number;
  }[],
): LineShiftItems => {
  const items = new Map<string, Map<string, number>>();
  for (const plan of plans) {
    const key = lineDayKey(plan.planDate, plan.plannedLineId);
    const day = items.get(key) ?? new Map<string, number>();
    day.set(plan.plannedShiftId, plan.itemId);
    items.set(key, day);
  }
  return items;
};
