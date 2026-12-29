import type { LineSchedulePlan } from '@omf-mes/api-client';

import { plantSeconds } from './line-schedules';
import {
  placeSetup,
  setupStartBefore,
  splitByBreaks,
  type SetupStep,
  type TimeSpan,
} from './plan-setup';
import { shiftSeconds, type PlanShift } from './plan-shifts';

export const HOUR = 3600;
const LEAD_HOURS = 2;
const MIN_REACH_HOURS = 12;

export type TimelineLane = 'planned' | 'expected';

interface Span extends TimeSpan {
  setupFrom: number | null;
}

export interface TimelineEntry {
  schedule: LineSchedulePlan | undefined;
  setup: readonly SetupStep[];
}

export interface TimelineBar extends TimeSpan {
  lane: TimelineLane;
  kind: SetupStep['kind'] | 'rest' | 'planned' | 'expected' | 'done' | 'over';
}

export interface TimelineOutside {
  lane: TimelineLane;
  side: 'before' | 'after';
  date: string;
  progress: LineSchedulePlan['progressCode'];
}

export interface TimelineRow {
  bars: TimelineBar[];
  outside: TimelineOutside[];
  restSeconds: number | null;
}

export interface Timeline {
  from: number;
  to: number;
  shiftEnd: number | null;
  rows: TimelineRow[];
}

export interface TimelineTick {
  seconds: number;
  newDay: boolean;
}

const isoOf = (seconds: number): string => new Date(seconds * 1000).toISOString();
export const dateOfSeconds = (seconds: number): string => isoOf(seconds).slice(0, 10);
export const timeOfSeconds = (seconds: number): string => isoOf(seconds).slice(11, 16);

const spanOf = (
  plan: LineSchedulePlan,
  lane: TimelineLane,
  setup: readonly SetupStep[],
  breaks: readonly TimeSpan[],
): Span | null => {
  const planned = lane === 'planned';
  const from = plantSeconds(planned ? plan.plannedStartAt : plan.expectedStartAt);
  const to = plantSeconds(planned ? plan.plannedEndAt : plan.expectedEndAt);
  if (from === null || to === null) return null;
  const setupFrom = planned
    ? setupStartBefore(from, setup, breaks)
    : plantSeconds(plan.expectedSetupStartAt);
  return { setupFrom: setupFrom !== null && setupFrom < from ? setupFrom : null, from, to };
};

const LANES: readonly TimelineLane[] = ['planned', 'expected'];
const byLaneAndTime = (a: TimelineBar, b: TimelineBar) =>
  LANES.indexOf(a.lane) - LANES.indexOf(b.lane) || a.from - b.from;

export const timelineOf = (
  entries: readonly TimelineEntry[],
  date: string,
  shift: PlanShift | undefined,
  breaks: readonly TimeSpan[],
): Timeline | null => {
  const spans = entries.map(({ schedule: plan, setup }) =>
    plan === undefined
      ? []
      : LANES.flatMap((lane) => {
          const span = spanOf(plan, lane, setup, breaks);
          return span === null ? [] : [{ plan, setup, lane, ...span }];
        }),
  );
  const all = spans.flat();
  const planned = all.filter((span) => span.lane === 'planned');
  const shiftStart = shift === undefined ? null : plantSeconds(`${date}T${shift.startTime}`);
  const shiftEnd =
    shift === undefined || shiftStart === null ? null : shiftStart + shiftSeconds(shift);
  const anchors = planned.length > 0 ? planned : all;
  if (shiftEnd === null && anchors.length === 0) return null;
  const start = shiftStart ?? Math.min(...anchors.map((span) => span.from));
  const end = shiftEnd ?? Math.max(...anchors.map((span) => span.to));
  const earliest = start - LEAD_HOURS * HOUR;
  const latest = end + Math.max(end - start, MIN_REACH_HOURS * HOUR);
  const isInside = (span: Span) => span.to > earliest && span.from < latest;
  const inside = all.filter(isInside);
  const from =
    Math.floor(
      Math.max(earliest, Math.min(start, ...inside.map((span) => span.setupFrom ?? span.from))) /
        HOUR,
    ) * HOUR;
  const to =
    Math.ceil(Math.min(latest, Math.max(end + HOUR, ...inside.map((span) => span.to))) / HOUR) *
    HOUR;

  const rows = spans.map((items): TimelineRow => {
    const bars: TimelineBar[] = [];
    const outside: TimelineOutside[] = [];
    let restSeconds: number | null = null;
    for (const span of items) {
      const { plan, setup, lane } = span;
      const done = plan.progressCode === 'FINISHED';
      const setupParts =
        span.setupFrom === null
          ? []
          : splitByBreaks({ from: span.setupFrom, to: span.from }, breaks);
      const workParts = splitByBreaks(span, lane === 'expected' && done ? [] : breaks);
      const rests = [...setupParts, ...workParts].filter((part) => part.rest);
      if (lane === 'expected' && !done)
        restSeconds = rests.reduce((sum, part) => sum + part.to - part.from, 0);
      if (!isInside(span)) {
        outside.push({
          lane,
          side: span.from < start ? 'before' : 'after',
          date: dateOfSeconds(done ? span.to : span.from),
          progress: plan.progressCode,
        });
        continue;
      }
      const add = (kind: TimelineBar['kind'], barFrom: number, barTo: number) => {
        const clipped = { from: Math.max(from, barFrom), to: Math.min(to, barTo) };
        if (clipped.from < clipped.to) bars.push({ lane, kind, ...clipped });
      };
      const overFrom =
        lane === 'expected' && !done && plan.exceedsShift === true && shiftEnd !== null
          ? Math.max(span.from, shiftEnd)
          : span.to;
      const workKind = lane === 'planned' ? 'planned' : done ? 'done' : 'expected';
      for (const step of placeSetup(setupParts, setup)) add(step.kind, step.from, step.to);
      for (const part of workParts) {
        if (part.rest) continue;
        add(workKind, part.from, Math.min(part.to, overFrom));
        add('over', Math.max(part.from, overFrom), part.to);
      }
      for (const part of rests) add('rest', part.from, part.to);
    }
    return { bars: bars.sort(byLaneAndTime), outside, restSeconds };
  });
  return { from, to, shiftEnd, rows };
};

const TICK_STEPS = [1, 2, 3, 4, 6, 12];
const TICK_WIDTH = 40;
const END_LABEL_WIDTH = 72;
const DEFAULT_WIDTH = 720;

export const ticksOf = (
  { from, to, shiftEnd }: Pick<Timeline, 'from' | 'to' | 'shiftEnd'>,
  measuredWidth: number,
): { ticks: TimelineTick[]; endLabelBefore: boolean } => {
  const hourWidth = ((measuredWidth || DEFAULT_WIDTH) * HOUR) / (to - from);
  const step = TICK_STEPS.find((hours) => hours * hourWidth >= TICK_WIDTH) ?? 24;
  const endLabelBefore =
    shiftEnd !== null && ((to - shiftEnd) / HOUR) * hourWidth < END_LABEL_WIDTH;
  const ticks: TimelineTick[] = [];
  for (let seconds = from; seconds < to; seconds += HOUR) {
    const hour = (seconds / HOUR) % 24;
    if (hour % step !== 0 || ((to - seconds) / HOUR) * hourWidth < TICK_WIDTH) continue;
    if (shiftEnd !== null) {
      const distance = ((seconds - shiftEnd) / HOUR) * hourWidth;
      const [left, right] = endLabelBefore
        ? [-END_LABEL_WIDTH - TICK_WIDTH, TICK_WIDTH]
        : [-TICK_WIDTH, END_LABEL_WIDTH];
      if (distance > left && distance < right) continue;
    }
    ticks.push({ seconds, newDay: hour === 0 && seconds !== from });
  }
  return { ticks, endLabelBefore };
};
