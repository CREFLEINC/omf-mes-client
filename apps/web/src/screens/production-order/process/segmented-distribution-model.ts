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

export interface ScheduledDraft {
  planDateSourceCode?: 'SYSTEM' | 'USER';
  planDate: string;
  plannedLineId: string;
  /** 교대. 빈 값은 교대를 모르는 계획(그날 모든 교대를 차지)이다. */
  plannedShiftId: string;
  plannedQty: string;
}

/** Routing 공정 하나의 표준 C/T — 금형이 필요한 공정은 기준 수량이 그 라인 기본 금형의 사용 캐비티 수다. */
export interface CycleOperation {
  seconds: number;
  moldRequired: boolean;
}

export interface DistributionTarget {
  plantId?: number | null;
  id: string;
  label: string;
  orderNo?: string;
  /** 품목 — 생산 전환(앞 칸과 품목 · 금형이 다른가)과 기본 금형을 물을 때 쓴다. */
  itemId?: number;
  itemCode?: string;
  itemName?: string;
  availableQty?: number;
  unit: string;
  pending: number;
  startDate?: string;
  lineId?: string;
  decimalScale?: number;
  /** 병목 공정의 표준 C/T(초) — 공정 목록(`cycleOperations`)이 없을 때 쓴다. */
  bottleneckCycleTimeSec?: number | null;
  /** 그 표준 C/T 동안 만드는 수량 — 공정 목록이 없을 때 쓴다. 없으면 1. */
  cycleQty?: number;
  /**
   * Routing 공정마다 표준 C/T 와 금형 필요 여부. 주면 조건(라인)마다 그 라인 기본 금형의 사용 캐비티 수로 기준 수량을 정하고
   * 병목을 다시 고른다(사용자 결정 2026-12-02 「A, B」 · 서버 #1222).
   */
  cycleOperations?: readonly CycleOperation[];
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
   * 이번 분배에서만 쓰는 기준 수량 — 비우면 기본값(그 라인 기본 금형의 사용 캐비티 수, 없으면 1). 캐비티 하나가 막혀 4개 중
   * 3개만 나오는 때를 계획 단에서 바로잡는다(사용자 결정 2026-12-02 「A, B」의 B). 저장하지 않는다.
   */
  cycleQty?: string;
  /**
   * 이번 분배에서만 쓰는 금형 교체 · 퍼징 시간(분) — 비우면 기본값(품목·BOM 정보 › 설비·금형의 그 라인 값). 0 이면 빼지
   * 않는다(사용자 2026-12-02 「이거 조정 가능해야하고 분배할 때, 확인도 가능해야지」). 저장하지 않는다.
   */
  moldChangeMinutes?: string;
  purgeMinutes?: string;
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
  /** 모자란 조건의 생산 라인 — 안내에 라인 이름을 적는다(사용자 지시 2026-12-02). */
  lineId: string;
  /** 넣지 못한 수량. */
  quantity: number;
  /** 그 조건이 쓸 수 있던 최대 수량 합. */
  capacity: number;
}
/** 칸에서 뺀 생산 전환 — 앞 칸과 품목이 다르면 퍼징, 기본 금형이 다르면 금형 교체(앞 계획이 없으면 빼지 않는다). */
export interface CellChangeover {
  purge: boolean;
  moldChange: boolean;
  /** 그 칸 가동 시간에서 뺀 시간(초) — 칸에 「퍼징 30분」처럼 보인다. */
  seconds: number;
}
/** 교대 달력의 한 칸 — 라인 · 날 · 교대. */
export interface DistributionCell {
  date: string;
  lineId: string;
  /** 교대 번호. 교대를 모르면 `WHOLE_DAY`. */
  shiftId: string;
  /** 최대 생산 가능 수량(가동 시간 − 전환 시간) ÷ 표준 C/T × 기준 수량. 표준 C/T 나 가동 시간을 모르면 없다. */
  capacity?: number;
  /** 그 칸에서 뺀 생산 전환. 빼지 않았으면 없다. */
  changeover?: CellChangeover;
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
  /** 분배를 마친 뒤의 교대 달력 칸 — 채운 칸 다음 칸은 같은 품목이 이어지니 전환을 빼지 않는다. */
  cells: DistributionCell[];
}
/** 근무일 조회의 하루 — `shifts` 는 교대별 가동 시간(휴식 뺀 값 · 서버 #1217). */
export interface CalendarDay {
  date: string;
  statusCode: string;
  capacityQty?: number;
  shifts?: readonly { shiftId: number; availableSeconds: number; capacityQty?: number }[];
}
export type CalendarDays = ReadonlyMap<string, readonly CalendarDay[]>;

/**
 * 쉬는 날 — 작업 캘린더가 휴일로 본 날. 캘린더가 정해지지 않은 날(UNDETERMINED)은 일요일을 휴일로 본다(달력 머리의 빨간 날과
 * 같게 — 사용자 지시 2026-12-02 「휴일에 값 입력을 막고 빗금으로 비활성화」).
 */
export const isRestDay = (date: string, day: CalendarDay | undefined) =>
  day?.statusCode === 'HOLIDAY' ||
  (day?.statusCode === 'UNDETERMINED' && new Date(`${date}T00:00:00Z`).getUTCDay() === 0);

/** 그 라인에서 한 품목의 기본 금형과 생산 전환 시간(서버 #1218 · #1222). */
export interface LineChangeover {
  moldId: number | null;
  cavityCount: number | null;
  activeCavityCount: number | null;
  moldChangeSeconds: number | null;
  purgeSeconds: number | null;
}
/** 조건 하나가 쓰는 라인의 전환 정보. */
export interface LineContext {
  /** 품목 → 그 라인 기본 금형 · 전환 시간. */
  changeovers: ReadonlyMap<number, LineChangeover>;
  /** 기간 직전 그 라인의 마지막 계획. 없으면 null. */
  lastPlanBefore: {
    planDate: string;
    shiftId: string;
    itemId: number;
    moldId: number | null;
  } | null;
}
/** 다른 계획이 찬 칸의 품목 — 라인의 하루 → 교대 → 품목. */
export type LineShiftItems = ReadonlyMap<string, ReadonlyMap<string, number>>;
export interface PreviewContext {
  /** 조건 id → 그 라인 전환 정보. */
  lines?: ReadonlyMap<string, LineContext>;
  takenItems?: LineShiftItems;
}

/**
 * 표준 C/T — `seconds` 동안 `qty` 만큼 만든다(사용자 결정 2026-12-02 「단위 표준 C/T 시간 동안에 기준 수량 N 만큼 생산이
 * 가능한 건데, 금형 캐비티 수량에서 기본적으로 값을 가져오되 …」).
 */
export interface StandardCycle {
  seconds: number;
  qty: number;
}

/**
 * 병목 공정 — 1개당 시간(표준 C/T ÷ 기준 수량)이 가장 긴 공정. 공정이 없거나 하나라도 표준 C/T 가 없으면 `null`.
 * 기준 수량이 없으면 1 이다.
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

/** Routing 공정 목록 → 표준 C/T 와 금형 필요 여부. 하나라도 표준 C/T 가 없으면 `undefined`(균등 분배). */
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

/**
 * 조건(라인)의 기본 표준 C/T — 공정 목록이 있으면 금형이 필요한 공정의 기준 수량을 그 라인 기본 금형의 사용 캐비티 수로
 * 두고 병목을 고른다. 없으면 대상의 병목 표준 C/T 와 기준 수량.
 */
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

/** 기준 수량이 금형 캐비티에서 왔나 — 병목이 금형이 필요한 공정이다. 「캐비티 4 중 3 사용」을 보일지 정한다. */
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

/** 조건이 쓰는 기준 수량 — 이번 분배에서 고친 값, 없으면 기본값. 잘못된 값이면 `null`. */
export const segmentCycleQty = (
  baseQty: number,
  segment: Pick<DistributionSegment, 'cycleQty'>,
): number | null => {
  const text = segment.cycleQty?.trim() ?? '';
  if (text === '') return baseQty;
  const value = Number(text);
  return /^\d+(?:\.\d{1,6})?$/.test(text) && value > 0 ? value : null;
};

/** 조건의 표준 C/T 와 기준 수량 — 그 라인 기본 금형을 반영하고, 이번 분배에서 고친 기준 수량이 있으면 그 값. */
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

/** 조건 줄에서 고친 전환 시간(분)이 맞는가 — 비우거나 0~1440 정수(품목 설비 · 금형 연결과 같은 범위). */
export const changeoverMinutesValid = (text: string | undefined): boolean => {
  const value = text?.trim() ?? '';
  return value === '' || (/^\d+$/.test(value) && Number(value) <= 1440);
};

const overrideSeconds = (text: string | undefined, base: number | null): number | null => {
  const value = text?.trim() ?? '';
  return value === '' || !changeoverMinutesValid(value) ? base : Number(value) * 60;
};

/**
 * 조건이 쓰는 라인 전환 정보 — 조건 줄에서 이번 분배만 고친 금형 교체 · 퍼징 시간을 분배할 품목에 덮는다. 설비 · 금형 연결이
 * 없는 품목도 고친 값이 있으면 그 값으로 뺀다(기본 금형은 모름).
 */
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

/* ── 라인의 시간 순 점유(생산 전환 판정) ─────────────────────────────────────────── */

interface Occupant {
  date: string;
  order: number;
  itemId: number | undefined;
  moldId?: number | null;
}

/** 교대 칸의 순서 — 같은 날 교대 시작 시각 순. 교대를 모르는(하루 전체) 계획은 그날 맨 앞. */
const shiftOrderOf = (shifts: readonly PlanShift[] | undefined) => {
  const sorted = [...(shifts ?? [])].sort(byStartTime);
  return (shiftId: string) => {
    if (shiftId === WHOLE_DAY) return -1;
    const index = sorted.findIndex((shift) => String(shift.id) === shiftId);
    return index === -1 ? Number(shiftId) : index;
  };
};

class LineTimeline {
  private readonly lines = new Map<string, Occupant[]>();
  add(lineId: string, occupant: Occupant) {
    const list = this.lines.get(lineId) ?? [];
    list.push(occupant);
    this.lines.set(lineId, list);
  }
  /** (날, 순서) 바로 앞 점유. */
  before(lineId: string, date: string, order: number): Occupant | undefined {
    let best: Occupant | undefined;
    for (const occupant of this.lines.get(lineId) ?? []) {
      const earlier = occupant.date < date || (occupant.date === date && occupant.order < order);
      if (!earlier) continue;
      if (
        best === undefined ||
        occupant.date > best.date ||
        (occupant.date === best.date && occupant.order > best.order)
      )
        best = occupant;
    }
    return best;
  }
}

/**
 * 칸의 생산 전환 — 앞 점유(없으면 기간 직전 계획)와 품목이 다르면 퍼징, 기본 금형이 다르면 금형 교체. 라인에 앞 계획이
 * 아예 없으면 전환을 알 수 없으니 빼지 않는다(사용자 2026-12-02 「라인의 첫 계획도 금형 교체와 퍼징을 둘 다 빼는 거 기본 동작을
 * 바꿔」 — 전에는 둘 다 뺐다). 품목을 모르면(품목 번호 없음 · 전환 정보 없음) 빼지 않는다.
 */
const changeoverAt = (
  itemId: number | undefined,
  context: LineContext | undefined,
  previous: Occupant | undefined,
): { change: CellChangeover; seconds: number } | undefined => {
  if (itemId === undefined || context === undefined) return undefined;
  const own = context.changeovers.get(itemId);
  if (own === undefined) return undefined;
  const last = context.lastPlanBefore;
  const prev =
    previous ??
    (last === null
      ? undefined
      : { date: last.planDate, order: -2, itemId: last.itemId, moldId: last.moldId });
  const moldOf = (occupant: Occupant) =>
    occupant.moldId !== undefined
      ? occupant.moldId
      : occupant.itemId === undefined
        ? undefined
        : context.changeovers.get(occupant.itemId)?.moldId;
  if (prev === undefined) return undefined;
  const prevMold = moldOf(prev);
  /* 등록된 시간이 없으면(0 · 미등록) 뺄 것도 표시할 것도 없다. */
  const purge = (own.purgeSeconds ?? 0) > 0 && prev.itemId !== itemId;
  const moldChange =
    (own.moldChangeSeconds ?? 0) > 0 &&
    prev.itemId !== itemId &&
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
  order: number;
  takenBy: string | undefined;
  holiday: boolean;
  /** 가동 초 — 교대별 값(휴식 뺀 값)이 있으면 그 값. 모르면 없다. */
  availableSeconds: number | undefined;
  /** 하루 상한(교대를 모르는 칸 · 기준 수량 1 로 센 값). */
  dayCapacity: number | undefined;
}

/** 조건 하나의 교대 칸 — 날짜 순, 같은 날은 교대 시작 시각 순. */
const slotsOf = (
  target: DistributionTarget,
  segment: DistributionSegment,
  occupied: TakenLineShifts,
  days: readonly CalendarDay[] | undefined,
): Slot[] => {
  const byDate = new Map((days ?? []).map((day) => [day.date, day]));
  const shifts = segmentShifts(target, segment.shiftId);
  const orderOf = shiftOrderOf(target.shifts);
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
        order: orderOf(shiftId),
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

/** 칸 최대 수량 — (가동 초 − 전환 초) × 기준 수량 ÷ 표준 C/T, 단위 소수 자릿수에서 버림. */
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
    /* 교대를 모르는 칸 — 서버 하루 상한(기준 수량 1)에 기준 수량을 곱한다. 전환은 빼지 않는다. */
    return Math.floor(slot.dayCapacity * cycle.qty * scale + 1e-9) / scale;
  }
  const seconds = Math.max(0, slot.availableSeconds - changeoverSeconds);
  /* 나눗셈의 부동소수 오차로 정수 경계 바로 아래가 되는 것을 막는다(5459.999… → 5460). */
  return Math.floor((seconds * cycle.qty * scale) / cycle.seconds + 1e-9) / scale;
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

/** 다른 계획 · 이 화면 계획으로 라인 점유를 만든다. */
const baseTimeline = (
  targets: readonly DistributionTarget[],
  existing: readonly OwnedDraft[],
  taken: TakenLineShifts,
  takenItems: LineShiftItems | undefined,
) => {
  const timeline = new LineTimeline();
  const lookup = new Map(targets.map((target) => [target.id, target]));
  const orderOf = shiftOrderOf(targets.find((target) => target.shifts)?.shifts);
  for (const [key, day] of taken) {
    const [date, lineId] = key.split('|') as [string, string];
    for (const shiftId of day.keys())
      timeline.add(lineId, {
        date,
        order: orderOf(shiftId),
        itemId: takenItems?.get(key)?.get(shiftId),
      });
  }
  for (const row of existing)
    if (row.planDate && row.plannedLineId)
      timeline.add(row.plannedLineId, {
        date: row.planDate,
        order: orderOf(row.plannedShiftId),
        itemId: lookup.get(row.owner)?.itemId,
      });
  return timeline;
};

/** 조건들의 칸을 판정한다 — 최대 수량은 지금 라인 점유 기준의 전환을 뺀 값. 같은 칸을 두 조건이 쓰면 앞 조건의 판정을 남긴다. */
const cellsOf = (
  targets: readonly DistributionTarget[],
  segments: readonly DistributionSegment[],
  occupied: TakenLineShifts,
  calendarBySegment: CalendarDays | undefined,
  timeline: LineTimeline,
  context: PreviewContext | undefined,
): DistributionCell[] => {
  const cells = new Map<string, DistributionCell>();
  for (const segment of segments) {
    if (segment.applied) continue;
    const target = targets.find((item) => item.id === segment.owner);
    if (!segmentReady(target, segment)) continue;
    const lineContext = segmentLineContext(target!, segment, context?.lines?.get(segment.id));
    const cycle = segmentCycle(target!, segment, lineContext);
    let slots: Slot[];
    try {
      slots = slotsOf(target!, segment, occupied, calendarBySegment?.get(segment.id));
    } catch {
      continue;
    }
    for (const slot of slots) {
      const key = JSON.stringify([slot.date, segment.lineId, slot.shiftId]);
      if (cells.has(key)) continue;
      const change =
        slot.availableSeconds === undefined
          ? undefined
          : changeoverAt(
              target!.itemId,
              lineContext,
              timeline.before(segment.lineId, slot.date, slot.order),
            );
      const capacity = slotCapacity(target!, slot, cycle, change?.seconds ?? 0);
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

/**
 * 교대 달력 칸 — 적용 전 조건이 쓰는 라인 · 날 · 교대마다 최대 수량, 다른 계획, 휴일. 분배 결과 없이(조건이 틀려 미리보기를
 * 못 만들 때) 다른 계획 · 이 화면 계획만으로 전환을 판정한다.
 */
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

/**
 * 분배 조건을 날짜 · 라인 · 교대별 계획으로 편다. 한 라인 · 한 날 · 한 교대에는 계획을 하나만 둔다(`line-day-plans.ts`) —
 * `taken`(다른 ERP W/O 계획) · `existing`(이 화면의 계획) · 앞 조건이 만든 계획이 차지한 칸은 균등 배분이 건너뛰고,
 * 일별 직접 입력이 그 칸에 수량을 넣으면 거부한다. 주야간 모두면 날마다 교대 시작 시각 순으로 칸을 채운다.
 * 표준 C/T 상한은 칸마다 (가동 시간 − 생산 전환 시간) ÷ 표준 C/T × 기준 수량이고, 칸을 채울 때마다 라인 점유가 늘어 다음 칸의
 * 전환 판정이 바뀐다. 다 넣지 못하면 `shortages` 에 남긴다(거부하지 않는다 — 화면이 까닭을 보이고 적용을 잠근다).
 */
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
  /* 계획이 찬 라인 · 날 · 교대 → 그 계획의 ERP W/O. 조건을 하나 펼 때마다 새로 만든 계획이 더해진다. */
  const occupied = takenLineShifts(
    existing.map((row) => ({ ...row, by: ownerName(row.owner) })),
    taken,
  );
  const timeline = baseTimeline(targets, existing, taken, context?.takenItems);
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
    const lineContext = segmentLineContext(target, segment, context?.lines?.get(segment.id));
    const cycle = segmentCycle(target, segment, lineContext);
    const limited = segment.mode === 'equal' && cycle !== null;
    if (limited) {
      if (
        !changeoverMinutesValid(segment.moldChangeMinutes) ||
        !changeoverMinutesValid(segment.purgeMinutes)
      )
        throw new Error(
          `${target.label}: 금형 교체와 퍼징 시간은 0~1440 사이의 정수(분)로 입력해 주세요.`,
        );
      const cavity =
        target.itemId === undefined
          ? undefined
          : lineContext?.changeovers.get(target.itemId)?.activeCavityCount;
      if (segmentCycleQty(baseCycle(target, cavity)?.qty ?? 1, segment) === null)
        throw new Error(`${target.label}: 기준 수량은 0보다 큰 수로 입력해 주세요.`);
    }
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
          /* 표준 C/T 상한 — 칸을 시간 순으로 최대 수량까지 채운다. 채운 칸은 곧바로 라인 점유가 된다(다음 칸 전환 판정). */
          let remaining = amount(segment.quantity);
          if (remaining <= 0) throw new Error('분배 수량은 0보다 커야 합니다.');
          let capacityTotal = 0;
          for (const slot of open) {
            const change =
              slot.availableSeconds === undefined
                ? undefined
                : changeoverAt(
                    target.itemId,
                    lineContext,
                    timeline.before(segment.lineId, slot.date, slot.order),
                  );
            const capacity = slotCapacity(target, slot, cycle, change?.seconds ?? 0);
            if (capacity === undefined)
              throw new Error(`${slot.date}: 최대 수량을 확인할 수 없습니다.`);
            const headroom = Math.max(
              0,
              Math.min(Number.MAX_SAFE_INTEGER, Math.round(capacity * SCALE)),
            );
            capacityTotal = add(capacityTotal, headroom);
            const quantity = Math.min(remaining, headroom);
            remaining -= quantity;
            pieces.push({ slot, quantity });
            if (quantity > 0)
              timeline.add(segment.lineId, {
                date: slot.date,
                order: slot.order,
                itemId: target.itemId,
              });
          }
          if (remaining > 0)
            result.shortages.push({
              owner: target.id,
              lineId: segment.lineId,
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
      if (!limited)
        timeline.add(segment.lineId, { date: slot.date, order: slot.order, itemId: target.itemId });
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
  /* 칸은 원래 점유(다른 계획 · 이 화면 계획)로 「계획 있음」을 가리고, 전환은 분배를 마친 라인 점유로 판정한다. */
  const baseOccupied = takenLineShifts(
    existing.map((row) => ({ ...row, by: ownerName(row.owner) })),
    taken,
  );
  result.cells = cellsOf(targets, segments, baseOccupied, calendarBySegment, timeline, context);
  return result;
};

/** 라인의 하루 열쇠(`line-day-plans.ts`)를 다시 쓴다 — 시험에서 다른 계획 품목 표를 만들 때. */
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
