import { describe, expect, it } from 'vitest';

import { isOutsideShift, minutesOfClock, shiftOf, type Shift } from './shift';
import type { WorkOrder } from './types';

const DAY: Shift = {
  shiftId: 41,
  plantId: 1,
  shiftCode: 'D',
  shiftName: '주간',
  startTime: '08:00:00',
  endTime: '20:00:00',
  crossesMidnight: false,
  processTypeCode: null,
  isActive: true,
  breaks: [],
};
const NIGHT: Shift = {
  shiftId: 42,
  plantId: 1,
  shiftCode: 'N',
  shiftName: '야간',
  startTime: '20:00:00',
  endTime: '08:00:00',
  crossesMidnight: true,
  processTypeCode: null,
  isActive: true,
  breaks: [],
};

const plan = (start: string, end?: string, plannedShiftId?: number): WorkOrder =>
  ({ plannedStartAt: start, plannedEndAt: end, plannedShiftId }) as WorkOrder;

describe('isOutsideShift — 계획 시간이 교대 시간 밖인가(omf-all-around#484)', () => {
  it.each([
    ['주간 안', DAY, plan('2026-09-02T08:00:00+07:00', '2026-09-02T20:00:00+07:00'), false],
    [
      '주간보다 일찍 시작',
      DAY,
      plan('2026-09-02T07:30:00+07:00', '2026-09-02T12:00:00+07:00'),
      true,
    ],
    [
      '주간보다 늦게 끝남',
      DAY,
      plan('2026-09-02T09:00:00+07:00', '2026-09-02T21:00:00+07:00'),
      true,
    ],
    [
      '야간 — 자정을 넘겨 다음 날 아침에 끝남',
      NIGHT,
      plan('2026-09-02T20:00:00+07:00', '2026-09-03T08:00:00+07:00'),
      false,
    ],
    [
      '야간 — 새벽에 시작한 일은 전날 시작한 교대 안',
      NIGHT,
      plan('2026-09-03T02:00:00+07:00', '2026-09-03T07:00:00+07:00'),
      false,
    ],
    [
      '야간 교대인데 낮 계획',
      NIGHT,
      plan('2026-09-02T09:00:00+07:00', '2026-09-02T17:00:00+07:00'),
      true,
    ],
    [
      '야간 — 끝이 다음 날 교대 끝을 넘김',
      NIGHT,
      plan('2026-09-02T22:00:00+07:00', '2026-09-03T09:00:00+07:00'),
      true,
    ],
    [
      '다른 시간대로 온 같은 순간(UTC)',
      DAY,
      plan('2026-09-02T01:00:00Z', '2026-09-02T13:00:00Z'),
      false,
    ],
    ['종료 시각이 없으면 시작만 본다', DAY, plan('2026-09-02T10:00:00+07:00'), false],
  ])('%s', (_name, shift, workOrder, expected) => {
    expect(isOutsideShift({ ...workOrder, plannedShiftId: shift.shiftId }, shift)).toBe(expected);
  });

  it('교대나 계획 시작을 모르면 «다르다»고 하지 않는다', () => {
    expect(isOutsideShift(plan('2026-09-02T05:00:00+07:00'), undefined)).toBe(false);
    expect(isOutsideShift({ plannedShiftId: 41 } as WorkOrder, DAY)).toBe(false);
    expect(isOutsideShift(plan('2026-09-02T05:00:00+07:00'), DAY)).toBe(false);
    expect(
      isOutsideShift(plan('2026-09-02T05:00:00+07:00', undefined, 41), { ...DAY, startTime: '?' }),
    ).toBe(false);
  });

  it('minutesOfClock 은 HH:mm(:ss) 만 읽는다', () => {
    expect(minutesOfClock('20:30:00')).toBe(20 * 60 + 30);
    expect(minutesOfClock('24:00')).toBeNull();
    expect(minutesOfClock('')).toBeNull();
  });
});

describe('shiftOf — 카드에 보일 교대', () => {
  const shifts = new Map([
    [41, DAY],
    [42, NIGHT],
  ]);

  it('정한 교대가 있으면 그 교대다', () => {
    expect(shiftOf(plan('2026-09-02T09:00:00+07:00', undefined, 42), shifts)).toBe(NIGHT);
  });

  it.each([
    ['08:00 → 주간', '2026-09-02T08:00:00+07:00', DAY],
    ['19:59 → 주간', '2026-09-02T19:59:00+07:00', DAY],
    ['20:00 → 야간', '2026-09-02T20:00:00+07:00', NIGHT],
    ['새벽 02:00 → 야간', '2026-09-02T02:00:00+07:00', NIGHT],
    ['UTC 로 온 01:00Z(공장 08:00) → 주간', '2026-09-02T01:00:00Z', DAY],
  ])('정한 교대가 없으면 계획 시작 시각이 드는 교대 — %s', (_name, start, expected) => {
    expect(shiftOf(plan(start), shifts)).toBe(expected);
  });

  it('교대 목록을 못 받았거나 계획 시작이 없으면 없다', () => {
    expect(shiftOf(plan('2026-09-02T09:00:00+07:00'), undefined)).toBeUndefined();
    expect(shiftOf({} as WorkOrder, shifts)).toBeUndefined();
  });
});
