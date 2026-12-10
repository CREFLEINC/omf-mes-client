import type { components } from '@omf-mes/api-client';

import { PLANT_UTC_OFFSET_MINUTES } from '../../patterns/plant-time';
import type { WorkOrder } from './types';

export type Shift = components['schemas']['Shift'];

const DAY_MINUTES = 24 * 60;

/** `HH:mm[:ss]` → 그날 0시부터 분. 읽을 수 없으면 `null`. */
export const minutesOfClock = (text: string): number | null => {
  const match = /^(\d{1,2}):(\d{2})/u.exec(text);
  if (match === null) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) return null;

  return hour * 60 + minute;
};

/** 시각이 붙은 값 → 공장 시각 기준 «1970-01-01 0시부터 분». 읽을 수 없으면 `null`. */
const plantMinutes = (value: string | undefined): number | null => {
  if (value === undefined || value === '') return null;
  const ms = new Date(value).getTime();
  if (Number.isNaN(ms)) return null;

  return Math.floor(ms / 60_000) + PLANT_UTC_OFFSET_MINUTES;
};

/** 자정을 넘는 교대는 야간이다 — 서버가 시각으로 정한 값(`crossesMidnight`)을 그대로 쓴다. */
export const isNightShift = (shift: Shift): boolean => shift.crossesMidnight;

/**
 * 계획 시각이 W/O 의 교대 시간 밖인가(omf-all-around#484). 서버 계획 확정의 경고 `PLAN_TIME_OUTSIDE_SHIFT` 와 같은 기준이다 —
 * 시작이 교대 시작보다 앞서거나 끝이 교대 끝보다 늦으면 밖이다. 자정을 넘는 교대는 다음 날 끝까지 본다.
 *
 * 교대 창은 계획 시작의 공장 날짜에 세운다. 자정을 넘는 교대에서 시작이 새벽(교대 끝 앞)이면 전날 시작한 교대다.
 * 교대·계획 시작을 모르면 판정하지 않는다(`false`) — 모르는 것을 «다르다»고 말하지 않는다.
 */
export const isOutsideShift = (workOrder: WorkOrder, shift: Shift | undefined): boolean => {
  /* W/O 에 정한 교대와만 견준다 — 계획 시각으로 짐작한 교대는 늘 그 시각을 담으므로 견줄 뜻이 없다. */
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

/** 이 공장 시각(분)이 교대 시간 안인가. 자정을 넘는 교대는 시작 뒤 또는 끝 앞이다. */
const isClockInShift = (clock: number, shift: Shift): boolean => {
  const start = minutesOfClock(shift.startTime);
  const end = minutesOfClock(shift.endTime);
  if (start === null || end === null) return false;

  return shift.crossesMidnight ? clock >= start || clock < end : clock >= start && clock < end;
};

/**
 * 카드에 보일 교대. W/O 에 정한 교대가 있으면 그것, 없으면 계획 시작 시각이 드는 교대다(사용자 지시 2026-12-10 — 교대를
 * 정하지 않은 W/O 도 주간/야간이 보여야 한다). 교대 목록을 못 받았거나 들 교대가 없으면 `undefined`.
 */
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
