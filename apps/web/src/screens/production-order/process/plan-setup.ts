import { plantSeconds } from './line-schedules';
import type { PlanShift } from './plan-shifts';
import { shiftPlanDate } from './plan-view-model';
import type { LineChangeover } from './segmented-distribution-model';

export interface SetupStep {
  kind: 'mold' | 'purge' | 'setup';
  seconds: number;
}

export interface TimeSpan {
  from: number;
  to: number;
}

export interface TimePart extends TimeSpan {
  rest: boolean;
}

const totalOf = (steps: readonly SetupStep[]) =>
  steps.reduce((sum, { seconds }) => sum + seconds, 0);

export const setupStepsOf = (
  setupMinutes: number | null | undefined,
  isManual: boolean,
  changeover: Pick<LineChangeover, 'moldChangeSeconds' | 'purgeSeconds'> | undefined,
): SetupStep[] => {
  const total = (setupMinutes ?? 0) * 60;
  if (total <= 0) return [];
  const whole: SetupStep[] = [{ kind: 'setup', seconds: total }];
  if (isManual || changeover === undefined) return whole;
  const purge: SetupStep = { kind: 'purge', seconds: changeover.purgeSeconds ?? 0 };
  const mold: SetupStep = { kind: 'mold', seconds: changeover.moldChangeSeconds ?? 0 };
  const matched = [[mold, purge], [purge]].find((steps) => Math.abs(totalOf(steps) - total) < 1);
  return matched?.filter(({ seconds }) => seconds > 0) ?? whole;
};

const REACH_DAYS = [-1, 0, 1, 2];

export const breakSpansOf = (
  date: string,
  shift: PlanShift | undefined,
  shifts: readonly PlanShift[],
  isClosed: (date: string) => boolean,
): TimeSpan[] => {
  if (shift === undefined) return [];
  const sameType = shifts.filter((item) => item.processTypeCode === shift.processTypeCode);
  return REACH_DAYS.map((days) => shiftPlanDate(date, days))
    .filter((day) => day === date || !isClosed(day))
    .flatMap((day) =>
      sameType.flatMap(({ startTime, breaks = [] }) => {
        const at = (time: string) =>
          plantSeconds(`${time >= startTime ? day : shiftPlanDate(day, 1)}T${time}`);
        return breaks.flatMap((item): TimeSpan[] => {
          const from = at(item.startTime);
          const to = at(item.endTime);
          return from === null || to === null || to <= from ? [] : [{ from, to }];
        });
      }),
    )
    .sort((a, b) => a.from - b.from);
};

export const splitByBreaks = ({ from, to }: TimeSpan, breaks: readonly TimeSpan[]): TimePart[] => {
  const parts: TimePart[] = [];
  let at = from;
  for (const rest of breaks) {
    if (rest.to <= at || rest.from >= to) continue;
    if (rest.from > at) parts.push({ rest: false, from: at, to: rest.from });
    const until = Math.min(rest.to, to);
    parts.push({ rest: true, from: Math.max(at, rest.from), to: until });
    at = until;
  }
  if (at < to) parts.push({ rest: false, from: at, to });
  return parts;
};

export const setupStartBefore = (
  start: number,
  steps: readonly SetupStep[],
  breaks: readonly TimeSpan[],
): number => {
  let at = start;
  let left = totalOf(steps);
  for (const rest of [...breaks].reverse()) {
    if (rest.from >= at) continue;
    const free = Math.max(0, at - rest.to);
    if (left <= free) break;
    left -= free;
    at = rest.from;
  }
  return at - left;
};

export const placeSetup = (
  parts: readonly TimePart[],
  steps: readonly SetupStep[],
): (TimeSpan & { kind: SetupStep['kind'] })[] => {
  const placed: (TimeSpan & { kind: SetupStep['kind'] })[] = [];
  const queue = steps.map((step) => ({ ...step }));
  for (const part of parts) {
    let at = part.from;
    while (!part.rest && at < part.to && queue[0] !== undefined) {
      const step = queue[0];
      const until = Math.min(part.to, at + step.seconds);
      placed.push({ kind: step.kind, from: at, to: until });
      step.seconds -= until - at;
      at = until;
      if (step.seconds <= 0) queue.shift();
    }
  }
  return placed;
};
