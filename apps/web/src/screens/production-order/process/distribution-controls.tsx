import { useEffect, useId, useRef, useState } from 'react';
import { AlertBanner, Button, Dialog, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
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
import { WHOLE_DAY, useLinePlans } from './line-day-plans';
import { expectedEndsOf, useLineSchedules } from './line-schedules';
import { firstShiftId, usePlanShifts, type PlanShift } from './plan-shifts';
import { plantToday } from '../../../patterns/plant-time';
import { shortenDatesIn } from '../../../patterns/date-display';
import { ItemSpecSuffix } from '../../../patterns/item-spec';
import { dotDate } from './board-period';
import { recommendedPlanDate } from './manual-plan-defaults';
import { shiftPlanDate } from './plan-view-model';
import { limitLabel, overLimits, segmentQuantity, shortageMessage } from './distribution-summary';
import { lotNotice, lotStep, splitByLot } from './lot-multiple';
import {
  ALL_SHIFTS,
  baseCycle,
  cycleFromMold,
  distributionCells,
  isRestDay,
  previewSegments,
  segmentDates,
  segmentReady,
  segmentShifts,
  type CalendarDay,
  type DayOverride,
  type DistributionCell,
  type DistributionSegment,
  type DistributionTarget,
  type ExistingPlan,
  type LineContext,
  type OwnedDraft,
  type PreviewContext,
  type SegmentPreview,
} from './segmented-distribution-model';
import './distribution-calendar.css';

const t = messages.erpWoDistribution.controls;

export interface ExistingDraft extends ExistingPlan {
  draftKey?: string;
}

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
  orderIds?: readonly number[];
  existing: readonly ExistingDraft[];
  unitLabelOf?: ((uomId: number) => string) | undefined;
  disabled: boolean;
  onApply: (drafts: OwnedDraft[], replace: DistributionReplace) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

const NO_REPLACE: DistributionReplace = { update: [], remove: [] };

const SCHEDULE_LOOKBACK_DAYS = 7;

const resultKey = (
  row: Pick<OwnedDraft, 'owner' | 'planDate' | 'plannedLineId' | 'plannedShiftId'>,
) => `${row.owner}:${row.planDate}:${row.plannedLineId}:${row.plannedShiftId}`;
const slotOf = (key: string) => {
  const parts = key.split(':');
  const shiftId = parts.pop() ?? '';
  const lineId = parts.pop() ?? '';
  const date = parts.pop() ?? '';
  return { owner: parts.join(':'), date, lineId, shiftId };
};
const withoutSlotsOf = (
  current: Record<string, string>,
  segments: readonly Pick<DistributionSegment, 'owner' | 'lineId' | 'start' | 'end'>[],
) => {
  const next = Object.fromEntries(
    Object.entries(current).filter(([key]) => {
      const slot = slotOf(key);
      return !segments.some(
        (segment) =>
          segment.owner === slot.owner &&
          segment.lineId === slot.lineId &&
          slot.date >= segment.start &&
          slot.date <= segment.end,
      );
    }),
  );
  return Object.keys(next).length === Object.keys(current).length ? current : next;
};
const qtyText = (value: number) => String(Number(value.toFixed(6)));

const shiftTime = (shift: PlanShift) =>
  `${shift.startTime.slice(0, 5)}~${shift.endTime.slice(0, 5)}`;

const sum = (values: readonly number[]) => Number(values.reduce((a, b) => a + b, 0).toFixed(6));

const NO_ORDER_IDS: readonly number[] = [];

export const DistributionControls = ({
  orders: givenOrders,
  orderIds = NO_ORDER_IDS,
  existing: givenExisting,
  unitLabelOf,
  disabled,
  onApply,
  onDirtyChange,
}: DistributionControlsProps) => {
  const id = useId();
  const [lastApplied, setLastApplied] = useState<Record<string, string>>({});
  const reopened = givenExisting.filter((row) => row.draftKey !== undefined);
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
  const shiftsOfOwner = (owner: string) => {
    const order = orders.find((each) => each.id === owner);
    return planShifts.shiftsOf(order?.plantId, order?.processIds);
  };
  const shiftTargets = orders.map((order) => {
    const shifts = planShifts.shiftsOf(order.plantId, order.processIds);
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
  const baselineOverrides = useRef<Record<string, string>>({});
  const baselineDays = useRef<Readonly<Record<string, DayOverride>>>({});
  const boardCells = useRef<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [message, setMessage] = useState('');
  const [overrides, setOverrides] = useState<Record<string, string>>({});
  const [dayOverrides, setDayOverrides] = useState<Readonly<Record<string, DayOverride>>>({});
  const [commonStart, setCommonStart] = useState(plantToday());
  const [commonEnd, setCommonEnd] = useState(shiftPlanDate(plantToday(), 6));
  const [commonLine, setCommonLine] = useState('');
  const [commonPeriodChanged, setCommonPeriodChanged] = useState(false);
  const [commonHoliday, setCommonHoliday] = useState('');
  const [commonShift, setCommonShift] = useState('');
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange]);

  const defaultShift = (owner: string) => {
    const shifts = shiftsOfOwner(owner);
    return shifts !== undefined && shifts.length > 1 ? ALL_SHIFTS : firstShiftId(shifts);
  };
  const createRow = (owner: string, quantity = ''): DistributionSegment => {
    const target = orders.find((order) => order.id === owner);
    const start = recommendedPlanDate(target?.startDate, plantToday());
    const previousLine = [...givenExisting]
      .reverse()
      .find((row) => row.owner === owner)?.plannedLineId;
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
  const zeroRows = active.filter(
    (row) => row.quantity.trim() !== '' && !(Number(row.quantity) > 0),
  );
  const zeroIds = new Set(zeroRows.map((row) => row.id));
  const splitEvenly = () => {
    const next = new Map<string, string>();
    for (const order of orders) {
      const own = active.filter((row) => row.owner === order.id);
      const zeros = own.filter((row) => zeroIds.has(row.id));
      if (zeros.length === 0) continue;
      const used = sum(own.filter((row) => !zeroIds.has(row.id)).map(segmentQuantity));
      const left = Number((order.pending - used).toFixed(6));
      const targets = left > 0 ? zeros : own;
      const total = left > 0 ? left : order.pending;
      const scale = 10 ** (order.decimalScale ?? 0);
      const lot = lotStep(order.lotSize, order.decimalScale ?? 0);
      const whole = Math.round(total * 1_000_000);
      if (lot > 0 && whole >= lot * targets.length) {
        const parts = splitByLot(whole, targets.length, lot);
        targets.forEach((row, index) => next.set(row.id, qtyText(parts[index]! / 1_000_000)));
        continue;
      }
      const units = Math.round(total * scale);
      const base = Math.floor(units / targets.length);
      const extra = units - base * targets.length;
      targets.forEach((row, index) =>
        next.set(row.id, String((base + (index < extra ? 1 : 0)) / scale)),
      );
    }
    if (next.size === 0) return;
    setRows((current) =>
      current.map((row) =>
        next.has(row.id) ? { ...row, quantity: next.get(row.id)!, applied: false } : row,
      ),
    );
    setDirty(true);
    setOverrides((current) =>
      withoutSlotsOf(
        current,
        rows.filter((row) => next.has(row.id)),
      ),
    );
    setMessage('');
  };
  const ready = active.filter((row) => segmentReady(targetOf(row.owner), row));
  const allReady = active.length > 0 && ready.length === active.length;

  const readyDates = ready.flatMap((row) => [row.start, row.end]).sort();
  const readyPlants = orders.flatMap((order) => (order.plantId ? [order.plantId] : []));
  const linePlans = useLinePlans(
    readyPlants,
    readyDates[0] ?? '',
    readyDates.at(-1) ?? '',
    orderIds,
    open && ready.length > 0,
  );
  const others = linePlans.data ?? [];
  const schedules = useLineSchedules(
    readyPlants,
    readyDates[0] ? shiftPlanDate(readyDates[0], -SCHEDULE_LOOKBACK_DAYS) : '',
    readyDates.at(-1) ?? '',
    open && ready.length > 0,
  );
  const calendarTargets: DistributionCalendarTarget[] = ready.flatMap((row) => {
    const order = targetOf(row.owner);
    if (!order?.plantId) return [];
    const base = baseCycle(order, 1);
    const lineItems = new Set(
      [
        ...others.filter((plan) => plan.lineId === row.lineId).map((plan) => plan.itemId),
        ...existing
          .filter((plan) => plan.plannedLineId === row.lineId)
          .map((plan) => targetOf(plan.owner)?.itemId),
      ].filter((itemId) => itemId !== undefined),
    );
    const itemIds =
      order.itemId === undefined
        ? []
        : [order.itemId, ...[...lineItems].filter((id) => id !== order.itemId)].slice(0, 20);
    return [
      {
        key: row.id,
        plantId: order.plantId,
        productionLineId: Number(row.lineId),
        from: row.start,
        to: row.end,
        ...(order.processIds?.[0] === undefined ? {} : { processId: order.processIds[0] }),
        ...(base === null
          ? {}
          : { capacity: { cycleTimeSec: base.seconds, decimalScale: order.decimalScale ?? 0 } }),
        ...(itemIds.length ? { itemIds } : {}),
      },
    ];
  });
  const plantsKnown = ready.every((row) => !!orders.find((item) => item.id === row.owner)?.plantId);
  const calendarQuery = useDistributionCalendar(
    open && (!plantsKnown || linePlans.isSuccess) ? calendarTargets : [],
  );
  const calendarBySegment = new Map<string, CalendarDay[]>();
  const lineContexts = new Map<string, LineContext>();
  for (const [key, value] of calendarQuery.data ?? []) {
    calendarBySegment.set(
      key,
      value.days.map((day) => {
        const override = dayOverrides[day.date];
        return override === undefined ? day : { ...day, override };
      }),
    );
    if (value.line) lineContexts.set(key, value.line);
  }
  const context: PreviewContext = {
    lines: lineContexts,
    expectedEnds: expectedEndsOf(schedules.data),
  };
  const dataPending =
    ready.length > 0 &&
    plantsKnown &&
    (linePlans.isPending ||
      schedules.isPending ||
      (calendarTargets.length > 0 && calendarQuery.isPending));
  const dataFailed = calendarQuery.isError || linePlans.isError;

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
        others,
        context,
      );
    } catch (error) {
      previewError = error instanceof Error ? error.message : t.checkConditions;
    }
  }

  const cells =
    preview?.cells ??
    (ready.length > 0 && !dataPending
      ? distributionCells(shiftTargets, rows, existing, calendarBySegment, others, context)
      : []);

  const candidates: OwnedDraft[] = preview ? [...preview.drafts] : [];
  if (preview && singleOrder) {
    const placed = new Set(candidates.map(resultKey));
    for (const cell of cells) {
      const draft = {
        owner: singleOrder.id,
        planDate: cell.date,
        plannedLineId: cell.lineId,
        plannedShiftId: cell.shiftId,
        plannedQty: '',
      };
      if (cell.holiday && !overrides[resultKey(draft)]?.trim()) continue;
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
      resultError = t.overLimit(
        limitLabel(over),
        formatQty(Number((total - over.pending).toFixed(6))),
        over.unit,
      );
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
        if (grouped.size === 0) throw new Error(t.enterQty);
        const reviewed = previewSegments(
          shiftTargets,
          [...grouped.values()],
          existing,
          undefined,
          plantToday(),
          others,
        );
        const sources = new Map(
          preview.drafts.map((row) => [resultKey(row), row.planDateSourceCode]),
        );
        const boardSources = new Map(
          reopened.map((row) => [resultKey(row), row.planDateSourceCode]),
        );
        finalDrafts = reviewed.drafts.map((row) => {
          const key = resultKey(row);
          const fromBoard =
            overrides[key] !== undefined && overrides[key] === boardCells.current[key];
          return {
            ...row,
            planDateSourceCode: fromBoard
              ? (boardSources.get(key) ?? sources.get(key) ?? 'USER')
              : overrides[key] !== undefined
                ? ('USER' as const)
                : (sources.get(key) ?? 'USER'),
          };
        });
      } catch (error) {
        resultError = error instanceof Error ? error.message : t.checkQty;
      }
    }
  }
  const shortages = preview?.shortages ?? [];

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
          ? { shiftId, label: t.wholeDay }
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
  const restIn = (days: ReadonlyMap<string, readonly CalendarDay[]>, date: string) =>
    ready.some((row) =>
      isRestDay(
        date,
        days.get(row.id)?.find((day) => day.date === date),
      ),
    );
  const restDates = new Set(calendarDates.filter((date) => restIn(calendarBySegment, date)));
  const toggleRest = (date: string) => {
    const rest = !restDates.has(date);
    const served = new Map(
      [...(calendarQuery.data ?? [])].map(([key, value]) => [key, value.days] as const),
    );
    setDayOverrides((current) => {
      const kept = Object.fromEntries(Object.entries(current).filter(([day]) => day !== date));
      return rest === restIn(served, date) ? kept : { ...kept, [date]: rest ? 'REST' : 'WORK' };
    });
    setOverrides((current) =>
      withoutSlotsOf(
        current,
        active.filter((row) => row.start <= date && date <= row.end),
      ),
    );
    setDirty(true);
    setMessage('');
  };
  const cellMap = new Map<string, DistributionCell>();
  for (const cell of cells) {
    const key = cellKey(cell.date, cell.lineId, cell.shiftId);
    if (!cellMap.has(key)) cellMap.set(key, cell);
  }
  const entries = new Map<string, CalendarEntry[]>();
  for (const row of edited) {
    const order = orders.find((item) => item.id === row.owner);
    const cell = cells.find(
      (item) =>
        item.owner === row.owner &&
        item.date === row.planDate &&
        item.lineId === row.plannedLineId &&
        item.shiftId === row.plannedShiftId,
    );
    const key = cellKey(row.planDate, row.plannedLineId, row.plannedShiftId);
    entries.set(key, [
      ...(entries.get(key) ?? []),
      {
        key: resultKey(row),
        qty: row.plannedQty,
        unit: order?.unit ?? '',
        editable: true,
        capacity: cell?.capacity,
        changeover: cell?.changeover,
        busyUntil: cell?.busyUntil,
        ...(!isSingle && order ? { ownerLabel: order.orderNo ?? order.label } : {}),
      },
    ]);
  }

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
                ? { title: t.loadFailed }
                : null;
  const allocatedOf = (owner: string) =>
    sum(rows.filter((row) => row.owner === owner && !row.applied).map(segmentQuantity));
  const placedOf = (owner: string) =>
    preview && !resultError
      ? sum(finalDrafts.filter((row) => row.owner === owner).map((row) => Number(row.plannedQty)))
      : allocatedOf(owner);

  const lotNotices = alert
    ? []
    : edited.flatMap((row) => {
        const key = resultKey(row);
        const typed = overrides[key];
        if (typed === undefined || typed === boardCells.current[key]) return [];
        const order = targetOf(row.owner);
        const qty = Number(typed);
        if (!order || (qty < (order.lotSize ?? 0) && placedOf(order.id) >= order.pending))
          return [];
        const notice = lotNotice(qty, order.lotSize, order.pending);
        if (notice === null) return [];
        const line = order.lines.find((item) => String(item.id) === row.plannedLineId)?.name ?? '';
        const shift =
          order.shifts?.find((item) => String(item.id) === row.plannedShiftId)?.name ?? '';
        const where = [dotDate(row.planDate), line, shift].filter(Boolean).join(' ');
        return [{ key, text: `${where} ${formatQty(qty)} ${order.unit}: ${notice}` }];
      });
  const applyBlock = disabled
    ? t.notEditable
    : !active.length
      ? t.noConditions
      : !allReady
        ? t.fillAll
        : dataPending
          ? t.loading
          : alert
            ? alert.title
            : !finalDrafts.length
              ? t.nothingToApply
              : '';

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
  const change = (key: string, patch: Partial<DistributionSegment>) => {
    const before = rows.find((row) => row.id === key);
    setRows((current) =>
      current.map((row) => (row.id === key ? { ...row, ...patch, applied: false } : row)),
    );
    setDirty(true);
    if (before)
      setOverrides((current) => withoutSlotsOf(current, [before, { ...before, ...patch }]));
    setMessage('');
  };

  const shiftIdsOf = (segment: DistributionSegment) =>
    segmentShifts(targetOf(segment.owner) ?? { shifts: undefined }, segment.shiftId).map((shift) =>
      shift === undefined ? WHOLE_DAY : String(shift.id),
    );
  const syncWithBoard = (current: readonly DistributionSegment[]) => {
    const covered = new Map<string, ExistingDraft[]>();
    const loose = new Map<string, ExistingDraft[]>();
    for (const row of reopened) {
      const holder = current.find(
        (segment) =>
          !segment.applied &&
          segment.owner === row.owner &&
          segment.lineId === row.plannedLineId &&
          segment.start <= row.planDate &&
          row.planDate <= segment.end &&
          shiftIdsOf(segment).includes(row.plannedShiftId),
      );
      const bucket = holder ? covered : loose;
      const key = holder ? holder.id : `${row.owner}|${row.plannedLineId}`;
      bucket.set(key, [...(bucket.get(key) ?? []), row]);
    }
    const qtyOf = (list: readonly ExistingDraft[]) =>
      qtyText(sum(list.map((row) => Number(row.plannedQty) || 0)));
    const kept = current
      .filter((segment) => segment.applied || covered.has(segment.id))
      .map((segment) =>
        segment.applied
          ? segment
          : {
              ...segment,
              mode: 'equal' as const,
              daily: {},
              quantity: qtyOf(covered.get(segment.id)!),
            },
      );
    const added = [...loose.values()].map((list): DistributionSegment => {
      const first = list[0]!;
      const dates = list.map((row) => row.planDate).sort();
      const shifts = [...new Set(list.map((row) => row.plannedShiftId))];
      return {
        id: `${id}-${++sequence.current}`,
        owner: first.owner,
        start: dates[0]!,
        end: dates.at(-1)!,
        lineId: first.plannedLineId,
        shiftId: shifts.length === 1 ? shifts[0]! : ALL_SHIFTS,
        mode: 'equal',
        includeHolidays: list.some(
          (row) => new Date(`${row.planDate}T00:00:00Z`).getUTCDay() === 0,
        ),
        quantity: qtyOf(list),
        daily: {},
      };
    });
    const next = [...kept, ...added];
    const board = new Map<string, string>();
    for (const row of reopened) {
      const key = resultKey(row);
      board.set(key, qtyText((Number(board.get(key)) || 0) + (Number(row.plannedQty) || 0)));
    }
    const cellsOf: Record<string, string> = {};
    for (const segment of next) {
      if (segment.applied) continue;
      let dates: string[] = [];
      try {
        dates = segmentDates(segment.start, segment.end);
      } catch {
        dates = [];
      }
      for (const date of dates)
        for (const shiftId of shiftIdsOf(segment)) {
          const key = resultKey({
            owner: segment.owner,
            planDate: date,
            plannedLineId: segment.lineId,
            plannedShiftId: shiftId,
          });
          cellsOf[key] = board.get(key) ?? '';
        }
    }
    return { rows: next, overrides: cellsOf };
  };

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    if (reopened.length > 0 && !(dirty && rows.length > 0)) {
      const synced = syncWithBoard(rows);
      setRows(synced.rows);
      baseline.current = synced.rows;
      setOverrides(synced.overrides);
      baselineOverrides.current = synced.overrides;
      boardCells.current = synced.overrides;
      setSelected([]);
      setDirty(false);
      setMessage('');
    } else if (rows.length === 0) {
      const initial = orders
        .filter((order) => order.pending > 0)
        .map((order) => createRow(order.id, String(order.pending)));
      setRows(initial);
      baseline.current = initial;
      baselineOverrides.current = {};
      boardCells.current = {};
    } else if (reopened.length === 0 && Object.keys(lastApplied).length) {
      const saved = givenExisting.some((row) => lastApplied[resultKey(row)] !== undefined);
      const next = saved ? rows.map((row) => ({ ...row, applied: true })) : rows;
      setRows(next);
      baseline.current = next;
      baselineOverrides.current = {};
      boardCells.current = {};
      setOverrides({});
      setLastApplied({});
    }
    setOpen(true);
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
        <section className="dist-summary" aria-label={t.distributionQty}>
          <div className="dist-summary-head">
            <div className="dist-summary-order">
              <span>{singleOrder.orderNo ?? singleOrder.label}</span>
              <p className="dist-summary-item">
                {singleOrder.itemCode && <span>{singleOrder.itemCode}</span>}
                {singleOrder.itemName && (
                  <strong>
                    {singleOrder.itemName}
                    <ItemSpecSuffix of={{ itemCode: singleOrder.itemCode }} />
                  </strong>
                )}
              </p>
            </div>
            <div className="dist-summary-figures">
              <div className="dist-summary-ratio">
                <span>{t.ratio(limitLabel(singleOrder))}</span>
                <p className={over ? 'is-over' : undefined}>
                  <strong>{formatQty(placed)}</strong>
                  <span>
                    {' '}
                    / {formatQty(singleOrder.pending)} {singleOrder.unit}
                  </span>
                </p>
              </div>
              <p className={`dist-summary-left${over ? ' is-over' : left > 0 ? ' has-left' : ''}`}>
                {over ? t.over : t.undistributed}{' '}
                <strong>
                  {formatQty(Math.abs(left))} {singleOrder.unit}
                </strong>
              </p>
            </div>
          </div>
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
          {t.auto}
        </Button>
        <Button
          size="md"
          variant="text"
          className="erp-wo-distribution-help-trigger"
          aria-label={t.autoHelp}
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
          title={t.auto}
          className="dialog-icon-auto erp-wo-distribution-dialog"
          closeOnBackdropClick={false}
          showCloseButton={false}
          footer={
            <>
              <Button variant="outlined" onClick={closeDialog}>
                {t.close}
              </Button>
              <Button
                variant="outlined"
                disabled={disabled || !dirty}
                onClick={() => {
                  setRows(baseline.current);
                  setOverrides(baselineOverrides.current);
                  setDayOverrides(baselineDays.current);
                  setMessage('');
                  setDirty(false);
                }}
              >
                {t.reset}
              </Button>
              <Button
                aria-describedby={`${id}-apply-note`}
                disabled={applyBlock !== ''}
                onClick={() => {
                  if (lock.current || applyBlock) return;
                  lock.current = true;
                  try {
                    if (finalDrafts.some((row) => row.planDate < plantToday()))
                      throw new Error(t.pastPlanDate);
                    const slots = new Map<string, ExistingDraft>();
                    for (const row of reopened)
                      if (!slots.has(resultKey(row))) slots.set(resultKey(row), row);
                    const kept = new Set(finalDrafts.map(resultKey));
                    const replace: DistributionReplace = reopened.length
                      ? {
                          update: finalDrafts.flatMap((row) => {
                            const was = slots.get(resultKey(row));
                            return was?.draftKey === undefined ||
                              (Number(was.plannedQty) === Number(row.plannedQty) &&
                                (was.planDateSourceCode ?? row.planDateSourceCode) ===
                                  row.planDateSourceCode)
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
                            .filter(
                              (row) =>
                                !kept.has(resultKey(row)) || slots.get(resultKey(row)) !== row,
                            )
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
                    baselineOverrides.current = overrides;
                    baselineDays.current = dayOverrides;
                    baseline.current = rows;
                    setDirty(false);
                    setMessage('');
                    setSelected([]);
                    setOpen(false);
                  } catch (error) {
                    setMessage(error instanceof Error ? error.message : t.applyFailed);
                  } finally {
                    lock.current = false;
                  }
                }}
              >
                {t.apply}
              </Button>
            </>
          }
          onClose={closeDialog}
        >
          <div id={`${id}-conditions`} className="dist-body">
            {single ?? (
              <div className="dist-orders">
                <h3 className="section-title">
                  {t.byOrder} <span className="field-note">{t.count(orders.length)}</span>
                </h3>
                <div className="erp-wo-preview-scroll">
                  <table className="erp-wo-distribution-owner-table">
                    <caption className="visually-hidden">{t.byOrder}</caption>
                    <thead>
                      <tr>
                        <th>ERP W/O</th>
                        <th>{t.remainingQty}</th>
                        <th>{t.distributionQty}</th>
                        <th>{t.undistributedQty}</th>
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
                            aria-label={t.orderConditions(order.label)}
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
                            <td data-align="end">
                              {formatQty(order.availableQty ?? order.pending)} {order.unit}
                              {order.availableQty !== undefined &&
                                order.pending < order.availableQty && (
                                  <span className="field-note">
                                    {t.planQty} {formatQty(order.pending)} {order.unit}
                                  </span>
                                )}
                            </td>
                            <td data-align="end">
                              {formatQty(placed)} {order.unit}
                            </td>
                            <td
                              data-align="end"
                              className={
                                left < 0
                                  ? 'dist-owner-over'
                                  : left > 0
                                    ? 'dist-owner-left'
                                    : undefined
                              }
                            >
                              {left < 0 ? t.overPrefix : ''}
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
              <AlertBanner
                variant="error"
                title={shortenDatesIn(alert.title)}
                action={
                  zeroRows.length > 0 && previewError !== '' && alert.title === previewError ? (
                    <Button size="sm" variant="outlined" disabled={disabled} onClick={splitEvenly}>
                      {t.equal}
                    </Button>
                  ) : undefined
                }
              >
                {alert.detail === undefined ? undefined : shortenDatesIn(alert.detail)}
              </AlertBanner>
            )}

            {canBulkEdit && selected.length >= 2 && (
              <section className="erp-wo-common-conditions" aria-label={t.bulkOptions}>
                <div className="erp-wo-common-conditions-header">
                  <span>{t.bulkOptions}</span>
                </div>
                {
                  <>
                    <div className="erp-wo-distribution-fields" id={`${id}-common-fields`}>
                      <div className="field-cell erp-wo-distribution-period">
                        <span className="field-label">{t.commonPeriod}</span>
                        <DistributionPeriodPicker
                          label={t.commonPeriod}
                          value={commonPeriodChanged ? [commonStart, commonEnd] : ['', '']}
                          placeholder={t.noChange}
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
                            {t.clearPeriod}
                          </Button>
                        )}
                      </div>
                      <div className="field-cell">
                        <span className="field-label">{t.commonLine}</span>
                        <DistributionLinePicker
                          label={t.commonLine}
                          lines={commonLines}
                          value={commonLine}
                          emptyLabel={t.noChange}
                          disabled={disabled || !selected.length}
                          optional
                          onChange={setCommonLine}
                        />
                      </div>
                      <div className="field-cell">
                        <span className="field-label">{t.commonShift}</span>
                        <Select
                          aria-label={t.commonShift}
                          size="sm"
                          value={commonShift}
                          disabled={disabled || !selected.length}
                          options={[
                            { value: '', label: t.noChange },
                            ...shiftChoices(
                              shiftsOfOwner(selectedOrders[0]?.id ?? focusedOrder?.id ?? '') ?? [],
                            ),
                          ]}
                          onChange={setCommonShift}
                        />
                      </div>
                      <div className="field-cell">
                        <span className="field-label">{t.commonHoliday}</span>
                        <Select
                          aria-label={t.commonHoliday}
                          size="sm"
                          value={commonHoliday}
                          disabled={disabled || !selected.length}
                          options={[
                            { value: '', label: t.noChange },
                            { value: 'no', label: t.excluded },
                            { value: 'yes', label: t.included },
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
                          {t.cancel}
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
                                throw new Error(t.commonLineInvalid);
                              const nextRows = rows.map((row) =>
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
                              );
                              setRows(nextRows);
                              setDirty(true);
                              setOverrides((current) =>
                                withoutSlotsOf(current, [
                                  ...rows.filter((row) => selected.includes(row.id)),
                                  ...nextRows.filter((row) => selected.includes(row.id)),
                                ]),
                              );
                              setMessage('');
                              setCommonPeriodChanged(false);
                              setCommonLine('');
                              setCommonHoliday('');
                              setCommonShift('');
                            } catch (error) {
                              setMessage(error instanceof Error ? error.message : t.checkCommon);
                            }
                          }}
                        >
                          {t.applyCommon}
                        </Button>
                      </div>
                    </div>
                  </>
                }
              </section>
            )}

            {focusedOrder && (
              <section className="dist-conditions" aria-label={t.conditions}>
                <div className="dist-conditions-head">
                  <h3 className="section-title">
                    {isSingle
                      ? t.conditions
                      : t.orderConditions(focusedOrder.orderNo ?? focusedOrder.label)}
                  </h3>
                </div>
                {visibleRows.length > 0 ? (
                  <DistributionConditionTable
                    invalidQtyIds={zeroIds}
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
                      const removed = rows.filter((item) => item.id === rowId);
                      setOverrides((current) => withoutSlotsOf(current, removed));
                    }}
                  />
                ) : (
                  <p className="field-note">{t.noOrderConditions}</p>
                )}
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
                    setOverrides((current) => withoutSlotsOf(current, [created]));
                  }}
                >
                  <Icon name="add" size={18} />
                  {t.addLine}
                </button>
              </section>
            )}

            {ready.length > 0 && !dataPending ? (
              <DistributionCalendar
                key={calendarDates[0] ?? ''}
                dates={calendarDates}
                lines={calendarLines}
                cells={cellMap}
                entries={entries}
                restDates={restDates}
                unit={focusedOrder?.unit ?? ''}
                unitLabelOf={unitLabelOf}
                disabled={disabled}
                onToggleRest={toggleRest}
                onChange={(key, value) => {
                  setOverrides((current) => ({ ...current, [key]: value }));
                  setMessage('');
                }}
              />
            ) : (
              <p className="dist-calendar-empty" role="status">
                {dataPending ? t.loading : t.fillToPreview}
              </p>
            )}
            {lotNotices.length > 0 && (
              <div className="erp-wo-planning-day-notice is-holiday" role="status">
                {lotNotices.map(({ key, text }) => (
                  <div key={key}>{text}</div>
                ))}
              </div>
            )}
            <p id={`${id}-apply-note`} className="visually-hidden">
              {applyBlock || t.applyNote}
            </p>
          </div>
        </Dialog>
      )}
    </section>
  );
};
