import type { components } from '@omf-mes/api-client';

import { PLANT_UTC_OFFSET_MINUTES } from '../../patterns/plant-time';
import type { WorkOrder } from './types';

export type Shift = components['schemas']['Shift'];

const DAY_MINUTES = 24 * 60;

export const minutesOfClock = (text: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})/u.exec(text);
  if (match === null) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;

  return hour * 60 + minute;
};

const plantMinutes = (value: string | undefined): number | null => {
  if (value === undefined || value === '') return null;
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return null;

  return Math.floor(ms / 60_000) + PLANT_UTC_OFFSET_MINUTES;
};

export const isNightShift = (shift: Shift): boolean => shift.crossesMidnight;

export const isOutsideShift = (workOrder: WorkOrder, shift: Shift | undefined): boolean => {
  if (shift === undefined || workOrder.plannedShiftId !== shift.shiftId) return false;
  const start = plantMinutes(workOrder.plannedStartAt);
  const shiftStart = minutesOfClock(shift.startTime);
  const shiftEnd = minutesOfClock(shift.endTime);
  if (start === null || shiftStart === null || shiftEnd === null) return false;

  const startClock = ((start % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
  let day = Math.floor(start / DAY_MINUTES);
  if (shift.crossesMidnight && startClock < shiftEnd) day -= 1;
  const windowStart = day * DAY_MINUTES + shiftStart;
  const windowEnd = day * DAY_MINUTES + shiftEnd + (shift.crossesMidnight ? DAY_MINUTES : 0);
  const end = plantMinutes(workOrder.plannedEndAt);

  return start < windowStart || (end !== null && end > windowEnd);
};

const isClockInShift = (clock: number, shift: Shift): boolean => {
  const start = minutesOfClock(shift.startTime);
  const end = minutesOfClock(shift.endTime);
  if (start === null || end === null) return false;

  return shift.crossesMidnight ? clock >= start || clock < end : clock >= start && clock < end;
};

export const shiftOf = (
  workOrder: WorkOrder,
  shifts: ReadonlyMap<number, Shift> | undefined,
): Shift | undefined => {
  if (shifts === undefined) return undefined;
  if (workOrder.plannedShiftId != null) {
    const assigned = shifts.get(workOrder.plannedShiftId);
    if (assigned !== undefined) return assigned;
  }
  const start = plantMinutes(workOrder.plannedStartAt);
  if (start === null) return undefined;
  const clock = ((start % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;

  return [...shifts.values()].find((shift) => shift.isActive && isClockInShift(clock, shift));
};
