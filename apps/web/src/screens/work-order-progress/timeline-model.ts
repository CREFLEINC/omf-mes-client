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

export const basisPosition = (axis: TimelineAxis, basisMs: number): number | null =>
  basisMs < axis.startMs || basisMs > axis.endMs
    ? null
    : ((basisMs - axis.startMs) / (axis.endMs - axis.startMs)) * 100;

export const centeringShift = (basisX: number, visibleLeft: number, visibleRight: number): number =>
  basisX - (visibleLeft + visibleRight) / 2;

export const dayLabel = (day: string): string => day.slice(5);
