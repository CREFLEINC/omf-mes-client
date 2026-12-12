import { PLANT_UTC_OFFSET, toPlantDateTimeParts } from '../../patterns/plant-time';

import { TICK_MS } from '../../patterns/use-now';

export interface TimeFieldDraft {
  date: string;
  time: string;
}

export const EMPTY_TIME_FIELD: TimeFieldDraft = { date: '', time: '' };

export interface IntervalDraft {
  startedAt: TimeFieldDraft;
  endedAt: TimeFieldDraft;
  stillOngoing: boolean;
}

export const EMPTY_INTERVAL: IntervalDraft = {
  startedAt: EMPTY_TIME_FIELD,
  endedAt: EMPTY_TIME_FIELD,
  stillOngoing: false,
};

export const toTimeFieldDraft = (at: Date): TimeFieldDraft =>
  toPlantDateTimeParts(at.toISOString()) ?? EMPTY_TIME_FIELD;

export const readTimeField = (field: TimeFieldDraft): Date | null => {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(field.date);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(field.time);
  if (dateMatch === null || timeMatch === null) return null;

  const at = new Date(`${field.date}T${field.time}:00${PLANT_UTC_OFFSET}`);
  if (Number.isNaN(at.getTime())) return null;

  const parts = toPlantDateTimeParts(at.toISOString());

  return parts?.date === field.date && parts.time === field.time ? at : null;
};

export interface IntervalMoments {
  started: Date | null;
  ended: Date | null;
}

const isTouched = (field: TimeFieldDraft): boolean => field.date !== '' || field.time !== '';

export const isUnreadable = (field: TimeFieldDraft): boolean =>
  isTouched(field) && readTimeField(field) === null;

export const readInterval = (draft: IntervalDraft): IntervalMoments => ({
  started: readTimeField(draft.startedAt),
  ended: draft.stillOngoing ? null : readTimeField(draft.endedAt),
});

export interface IntervalErrors {
  startedAt: 'required' | 'future' | 'order' | 'incomplete' | null;
  endedAt: 'future' | 'order' | 'incomplete' | null;
}

export const NO_INTERVAL_ERRORS: IntervalErrors = { startedAt: null, endedAt: null };

export const validateInterval = (
  draft: IntervalDraft,
  now: Date,
  tolerance = TICK_MS,
): IntervalErrors => {
  const limit = now.getTime() + tolerance;
  const { started, ended } = readInterval(draft);

  const startedAt = ((): IntervalErrors['startedAt'] => {
    if (isUnreadable(draft.startedAt)) return 'incomplete';
    if (started === null) return 'required';

    return started.getTime() > limit ? 'future' : null;
  })();

  const endedAt = ((): IntervalErrors['endedAt'] => {
    if (draft.stillOngoing) return null;
    if (isUnreadable(draft.endedAt)) return 'incomplete';
    if (ended === null) return null;

    return ended.getTime() > limit ? 'future' : null;
  })();

  if (
    startedAt === null &&
    endedAt === null &&
    started !== null &&
    ended !== null &&
    ended.getTime() < started.getTime()
  ) {
    return { startedAt: 'order', endedAt: 'order' };
  }

  return { startedAt, endedAt };
};

export const hasIntervalError = (errors: IntervalErrors): boolean =>
  errors.startedAt !== null || errors.endedAt !== null;

export const intervalMinutes = (moments: IntervalMoments): number | null => {
  const { started, ended } = moments;
  if (started === null || ended === null) return null;

  return Math.round((ended.getTime() - started.getTime()) / 60_000);
};

export interface IntervalRange {
  startedAt: string;
  endedAt: string | null;
}

const OPEN_END = Number.POSITIVE_INFINITY;

const rangeBounds = (range: IntervalRange): { from: number; to: number } | null => {
  const from = new Date(range.startedAt).getTime();
  if (Number.isNaN(from)) return null;

  if (range.endedAt === null) return { from, to: OPEN_END };

  const to = new Date(range.endedAt).getTime();

  return { from, to: Number.isNaN(to) ? OPEN_END : to };
};

export const findOverlaps = <T extends IntervalRange>(
  existing: readonly T[],
  moments: IntervalMoments,
): T[] => {
  const { started, ended } = moments;
  if (started === null) return [];

  const from = started.getTime();
  const to = ended === null ? OPEN_END : ended.getTime();

  return existing.filter((one) => {
    const bounds = rangeBounds(one);
    if (bounds === null) return false;

    return from < bounds.to && bounds.from < to;
  });
};
