/**
 * 생산계획의 교대 — 기준정보 관리 › 교대 관리(W-06-26)의 공장별 교대(주간 · 야간 등).
 * 계획은 생산 라인을 고르면 교대도 고른다(사용자 결정 2026-12-02). 한 라인 · 한 날 · 한 교대에는 계획 하나(`line-day-plans.ts`).
 */
import { useShifts } from '../../shift-management/queries';

export interface PlanShift {
  id: number;
  plantId: number;
  code: string;
  name: string;
  /** HH:mm:ss */
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
  /** 휴식(점심 · 휴식 · 야식) — 교대 시작에 가까운 것부터(서버 #1215). */
  breaks?: readonly { breakName: string; startTime: string; endTime: string }[];
}

const NO_SHIFTS: readonly PlanShift[] = [];

/**
 * 모든 공장의 활성 교대를 한 번에 받아 공장별로 나눈다(교대는 공장마다 몇 개뿐이다). 시작 시각 순 — 첫 교대가 기본값이다.
 * 받는 중이거나 받지 못했으면 `shiftsOf` 가 `undefined` 를 준다(교대를 모름 — 고르기를 막지 않고 기다린다).
 */
export const usePlanShifts = () => {
  const query = useShifts('all');
  const active = (query.data ?? [])
    .filter((shift) => shift.isActive)
    .map((shift): PlanShift => ({
      id: shift.shiftId,
      plantId: shift.plantId,
      code: shift.shiftCode,
      name: shift.shiftName,
      startTime: shift.startTime,
      endTime: shift.endTime,
      crossesMidnight: shift.crossesMidnight,
      breaks: shift.breaks ?? [],
    }));
  const shiftsOf = (plantId: number | null | undefined): readonly PlanShift[] | undefined =>
    !query.isSuccess || plantId == null
      ? undefined
      : active.filter((shift) => shift.plantId === plantId);
  /** 교대 이름. 모르는 번호는 번호를 그대로 보인다. */
  const shiftName = (shiftId: string): string =>
    shiftId === ''
      ? ''
      : ((query.data ?? []).find((shift) => String(shift.shiftId) === shiftId)?.shiftName ??
        `교대 ${shiftId}`);
  /** 교대 시작 시각(HH:mm:ss). 모르는 번호는 `undefined` — 계획 확정 순서를 정한다(omf-all-around#478). */
  const shiftStart = (shiftId: string): string | undefined =>
    shiftId === ''
      ? undefined
      : (query.data ?? []).find((shift) => String(shift.shiftId) === shiftId)?.startTime;
  return { isPending: query.isPending, isError: query.isError, shiftsOf, shiftName, shiftStart };
};

/** 처음 고를 교대 — 시작 시각이 가장 이른 교대(보통 주간). */
export const firstShiftId = (shifts: readonly PlanShift[] | undefined): string =>
  shifts?.[0] === undefined ? '' : String(shifts[0].id);

/** 교대 칸 선택지. */
/** 교대 칸 선택지 — 이름만(DAY · NIGHT). 시간은 화면에 한 번만 둔다(사용자 지시 2026-12-02 · `shiftHoursText`). */
export const shiftOptions = (shifts: readonly PlanShift[] | undefined = NO_SHIFTS) =>
  shifts.map((shift) => ({ value: String(shift.id), label: shift.name }));

/** 교대 시간 한 줄 — 「DAY 07:00~20:00, NIGHT 20:00~07:00」(시작 시각 순). */
export const shiftHoursText = (shifts: readonly PlanShift[] | undefined = NO_SHIFTS): string =>
  [...shifts]
    .sort((a, b) => a.startTime.localeCompare(b.startTime))
    .map((shift) => `${shift.name} ${shift.startTime.slice(0, 5)}~${shift.endTime.slice(0, 5)}`)
    .join(', ');

const seconds = (time: string): number => {
  const [hour = 0, minute = 0, second = 0] = time.split(':').map(Number);
  return hour * 3600 + minute * 60 + second;
};

/** 교대 길이(초). 자정을 넘으면 다음 날 끝까지 센다. */
export const shiftSeconds = (
  shift: Pick<PlanShift, 'startTime' | 'endTime' | 'crossesMidnight'>,
): number => {
  const span = seconds(shift.endTime) - seconds(shift.startTime);
  return shift.crossesMidnight || span <= 0 ? span + 86_400 : span;
};

/** 휴식 합(초) — 교대 관리와 같은 계산. */
export { breakSeconds } from '../../shift-management/shift-time';
