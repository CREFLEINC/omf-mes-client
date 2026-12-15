import { activeLocale, messages } from '@omf-mes/i18n';

import { useShifts } from '../../shift-management/queries';

export interface PlanShift {
  id: number;
  plantId: number;
  code: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  breaks?: readonly { breakName: string; startTime: string; endTime: string }[];
}

/** 교대에는 베트남어 이름 칸이 없어 표준 코드(DAY·NIGHT)만 화면 언어로 바꾸고, 나머지는 등록 이름을 쓴다(omf-all-around#501). */
export const shiftLabel = (shift: { shiftCode: string; shiftName: string }): string =>
  activeLocale() === 'ko'
    ? shift.shiftName
    : (messages.erpWoPlanning.shifts.byCode[shift.shiftCode] ?? shift.shiftName);

const labelOf = (
  shifts: readonly { shiftId: number; shiftCode: string; shiftName: string }[] | undefined,
  shiftId: string,
): string | undefined => {
  const shift = shifts?.find((entry) => String(entry.shiftId) === shiftId);
  return shift === undefined ? undefined : shiftLabel(shift);
};

const NO_SHIFTS: readonly PlanShift[] = [];

export const usePlanShifts = () => {
  const query = useShifts('all');
  const active = (query.data ?? [])
    .filter((shift) => shift.isActive)
    .map((shift): PlanShift => ({
      id: shift.shiftId,
      plantId: shift.plantId,
      code: shift.shiftCode,
      name: shiftLabel(shift),
      startTime: shift.startTime,
      endTime: shift.endTime,
      crossesMidnight: shift.crossesMidnight,
      breaks: shift.breaks ?? [],
    }));
  const shiftsOf = (plantId: number | null | undefined): readonly PlanShift[] | undefined =>
    !query.isSuccess || plantId == null
      ? undefined
      : active.filter((shift) => shift.plantId === plantId);
  const shiftName = (shiftId: string): string =>
    shiftId === ''
      ? ''
      : (labelOf(query.data, shiftId) ?? messages.erpWoPlanning.shifts.fallback(shiftId));
  const shiftStart = (shiftId: string): string | undefined =>
    shiftId === ''
      ? undefined
      : (query.data ?? []).find((shift) => String(shift.shiftId) === shiftId)?.startTime;
  return { isPending: query.isPending, isError: query.isError, shiftsOf, shiftName, shiftStart };
};

export const firstShiftId = (shifts: readonly PlanShift[] | undefined): string =>
  shifts?.[0] === undefined ? '' : String(shifts[0].id);

export const shiftOptions = (shifts: readonly PlanShift[] | undefined = NO_SHIFTS) =>
  shifts.map((shift) => ({ value: String(shift.id), label: shift.name }));

export const shiftHoursText = (shifts: readonly PlanShift[] | undefined = NO_SHIFTS): string =>
  [...shifts]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((shift) => `${shift.name} ${shift.startTime.slice(0, 5)}~${shift.endTime.slice(0, 5)}`)
    .join(', ');

const seconds = (time: string): number => {
  const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number);
  return hour * 3600 + minute * 60 + second;
};

export const shiftSeconds = (
  shift: Pick<PlanShift, 'startTime' | 'endTime' | 'crossesMidnight'>,
): number => {
  const span = seconds(shift.endTime) - seconds(shift.startTime);
  return shift.crossesMidnight || span <= 0 ? span + 86_400 : span;
};

export { breakSeconds } from '../../shift-management/shift-time';
