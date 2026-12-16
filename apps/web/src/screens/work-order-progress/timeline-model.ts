import { PLANT_UTC_OFFSET } from '../../patterns/plant-time';

import type { WorkOrderRow } from './row-view';

export interface TimelineAxis {
  days: readonly string[];
  startMs: number;
  endMs: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export const toTimelineAxis = (days: readonly string[]): TimelineAxis | null => {
  const first = days[0];
  if (first === undefined) return null;

  const startMs = Date.parse(`${first}T00:00:00${PLANT_UTC_OFFSET}`);
  if (Number.isNaN(startMs)) return null;

  return { days, startMs, endMs: startMs + days.length * DAY_MS };
};

export interface TimelineSpan {
  left: number;
  width: number;
}

export interface TimelineBar {
  plan: TimelineSpan;
  late: TimelineSpan | null;
}

const parseInstant = (value: string | undefined): number | null => {
  if (value === undefined || value === '') return null;

  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
};

const spanOf = (axis: TimelineAxis, fromMs: number, toMs: number): TimelineSpan | null => {
  const from = Math.max(axis.startMs, fromMs);
  const to = Math.min(axis.endMs, toMs);
  if (to < from) return null;

  const total = axis.endMs - axis.startMs;

  return { left: ((from - axis.startMs) / total) * 100, width: ((to - from) / total) * 100 };
};

export const toTimelineBar = (
  row: Pick<WorkOrderRow, 'plannedStartAt' | 'plannedEndAt' | 'delay'>,
  axis: TimelineAxis,
  basisMs: number,
): TimelineBar | null => {
  const startMs = parseInstant(row.plannedStartAt);
  if (startMs === null) return null;

  const endMs = parseInstant(row.plannedEndAt);
  const plan = spanOf(axis, startMs, endMs === null ? startMs : Math.max(startMs, endMs));
  if (plan === null) return null;

  const late =
    row.delay === 'delayed' && endMs !== null && basisMs > endMs
      ? spanOf(axis, endMs, basisMs)
      : null;

  return { plan, late: late !== null && late.width > 0 ? late : null };
};

type Interval = readonly [from: number, to: number];

export interface TimelinePill<Row> {
  span: TimelineSpan;
  segments: { row: Row; span: TimelineSpan }[];
  rests: TimelineSpan[];
}

const restIntervalsOf = (axis: TimelineAxis, restDays: ReadonlySet<string>): Interval[] =>
  axis.days.flatMap((day, index) =>
    restDays.has(day)
      ? [[axis.startMs + index * DAY_MS, axis.startMs + (index + 1) * DAY_MS] as const]
      : [],
  );

const workingGap = (from: number, to: number, rests: readonly Interval[]): number =>
  to <= from
    ? 0
    : rests.reduce(
        (gap, [restFrom, restTo]) =>
          gap - Math.max(0, Math.min(to, restTo) - Math.max(from, restFrom)),
        to - from,
      );

const cutOut = (pieces: readonly Interval[], [cutFrom, cutTo]: Interval): Interval[] =>
  pieces.flatMap(([from, to]): Interval[] =>
    cutTo <= from || cutFrom >= to
      ? [[from, to]]
      : [[from, cutFrom] as const, [cutTo, to] as const].filter(
          ([pieceFrom, pieceTo]) => pieceTo > pieceFrom,
        ),
  );

const spanWithin = ([outerFrom, outerTo]: Interval, [from, to]: Interval): TimelineSpan => ({
  left: ((from - outerFrom) / (outerTo - outerFrom)) * 100,
  width: ((to - from) / (outerTo - outerFrom)) * 100,
});

export const toTimelinePills = <Row extends Pick<WorkOrderRow, 'plannedStartAt' | 'plannedEndAt'>>(
  rowsByPlannedStart: readonly Row[],
  axis: TimelineAxis,
  restDays?: ReadonlySet<string>,
): TimelinePill<Row>[] => {
  const rests = restDays === undefined ? [] : restIntervalsOf(axis, restDays);
  const planned = rowsByPlannedStart.flatMap((row) => {
    const start = parseInstant(row.plannedStartAt);
    if (start === null) return [];

    const end = parseInstant(row.plannedEndAt);
    return [{ row, start, end: end === null ? start : Math.max(start, end) }];
  });

  const groups: (typeof planned)[] = [];
  let reach = Number.NEGATIVE_INFINITY;
  for (const item of planned) {
    const open = groups[groups.length - 1];
    if (open !== undefined && workingGap(reach, item.start, rests) < DAY_MS) {
      open.push(item);
      reach = Math.max(reach, item.end);
    } else {
      groups.push([item]);
      reach = item.end;
    }
  }

  return groups.flatMap((group) => {
    const first = group[0];
    if (first === undefined) return [];

    const to = Math.max(...group.map((item) => item.end));
    const span = spanOf(axis, first.start, to);
    if (span === null) return [];

    const shown: Interval = [Math.max(axis.startMs, first.start), Math.min(axis.endMs, to)];
    if (shown[1] === shown[0]) {
      return [{ span, segments: [{ row: first.row, span: { left: 0, width: 100 } }], rests: [] }];
    }

    const segments = group.flatMap((item, index) => {
      const sameStart = group.filter((other) => other.start === item.start);
      const nextStart = group.find((other) => other.start > item.start)?.start ?? to;
      const from = Math.max(shown[0], item.start);
      const share = (Math.min(shown[1], nextStart) - from) / sameStart.length;
      if (share <= 0) return [];

      const order = index - group.indexOf(sameStart[0] ?? item);
      const pieceFrom = from + share * order;
      return [{ row: item.row, span: spanWithin(shown, [pieceFrom, pieceFrom + share]) }];
    });
    const idle = group.reduce<Interval[]>(
      (pieces, item) => cutOut(pieces, [item.start, item.end]),
      rests.flatMap(([restFrom, restTo]): Interval[] => {
        const from = Math.max(shown[0], restFrom);
        const until = Math.min(shown[1], restTo);
        return until > from ? [[from, until]] : [];
      }),
    );

    return [{ span, segments, rests: idle.map((piece) => spanWithin(shown, piece)) }];
  });
};

export const basisPosition = (axis: TimelineAxis, basisMs: number): number | null =>
  basisMs < axis.startMs || basisMs > axis.endMs
    ? null
    : ((basisMs - axis.startMs) / (axis.endMs - axis.startMs)) * 100;

export const centeringShift = (basisX: number, visibleLeft: number, visibleRight: number): number =>
  basisX - (visibleLeft + visibleRight) / 2;

export const dayLabel = (day: string): string => day.slice(5);
