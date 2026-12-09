import { PLANT_UTC_OFFSET, plantToday } from '../../patterns/plant-time';

/** 기간 고르는 법 — [오늘 | 최근 7일 | 기간 선택](사용자 결정 2026-12-09: 기본은 최근 7일, 나머지는 직접 고른다). */
export type PeriodKind = 'today' | 'week' | 'custom';

/** 공장 달력 날짜 두 개(`YYYY-MM-DD`), 둘 다 포함. */
export interface Period {
  from: string;
  to: string;
}

/** 한 번에 볼 수 있는 가장 긴 기간(사용자 결정 2026-12-09 — 최대 3개월). */
export const MAX_PERIOD_DAYS = 92;

const DAY_MS = 24 * 60 * 60 * 1000;

const utcOf = (date: string): number => Date.parse(`${date}T00:00:00Z`);

/** 날짜에 `days` 일을 더한다. 달력 셈이라 시간대와 무관하다. */
export const addDays = (date: string, days: number): string =>
  new Date(utcOf(date) + days * DAY_MS).toISOString().slice(0, 10);

/** 기간의 날 수 — 같은 날이면 1. */
export const periodDays = (period: Period): number =>
  Math.round((utcOf(period.to) - utcOf(period.from)) / DAY_MS) + 1;

export const todayPeriod = (today: string = plantToday()): Period => ({ from: today, to: today });

/** 오늘을 포함한 지난 7일. */
export const weekPeriod = (today: string = plantToday()): Period => ({
  from: addDays(today, -6),
  to: today,
});

export type PeriodProblem = 'order' | 'tooLong' | 'incomplete';

/** 직접 고른 기간이 조회할 수 있는 꼴인지 — 문제가 없으면 `null`. */
export const periodProblemOf = (period: Period): PeriodProblem | null => {
  if (Number.isNaN(utcOf(period.from)) || Number.isNaN(utcOf(period.to))) return 'incomplete';
  if (period.from > period.to) return 'order';
  if (periodDays(period) > MAX_PERIOD_DAYS) return 'tooLong';

  return null;
};

/**
 * 서버에 보낼 시각 범위 — 시작일 0시 이상, 종료일 «다음 날» 0시 미만(공장 시각).
 * 종료일 하루를 다 담으려면 끝을 다음 날로 넘겨야 한다.
 */
export const periodRange = (period: Period): { from: string; to: string } => ({
  from: `${period.from}T00:00:00${PLANT_UTC_OFFSET}`,
  to: `${addDays(period.to, 1)}T00:00:00${PLANT_UTC_OFFSET}`,
});

/** 단추에 적는 짧은 날짜 `MM-DD`. */
export const shortDate = (date: string): string => date.slice(5);
