import { PLANT_UTC_OFFSET, plantToday } from '../../patterns/plant-time';

export type PeriodKind = 'today' | 'week' | 'custom';

export interface Period {
  from: string;
  to: string;
}

export const MAX_PERIOD_DAYS = 92;

const DAY_MS = 24 * 60 * 60 * 1000;

const utcOf = (date: string): number => Date.parse(`${date}T00:00:00Z`);

export const addDays = (date: string, days: number): string =>
  new Date(utcOf(date) + days * DAY_MS).toISOString().slice(0, 10);

export const periodDays = (period: Period): number =>
  Math.round((utcOf(period.to) - utcOf(period.from)) / DAY_MS) + 1;

export const todayPeriod = (today: string = plantToday()): Period => ({ from: today, to: today });

export const weekPeriod = (today: string = plantToday()): Period => ({
  from: addDays(today, -6),
  to: today,
});

export type PeriodProblem = 'order' | 'tooLong' | 'incomplete';

export const periodProblemOf = (period: Period): PeriodProblem | null => {
  if (Number.isNaN(utcOf(period.from)) || Number.isNaN(utcOf(period.to))) return 'incomplete';
  if (period.from > period.to) return 'order';
  if (periodDays(period) > MAX_PERIOD_DAYS) return 'tooLong';

  return null;
};

export const periodRange = (period: Period): { from: string; to: string } => ({
  from: `${period.from}T00:00:00${PLANT_UTC_OFFSET}`,
  to: `${addDays(period.to, 1)}T00:00:00${PLANT_UTC_OFFSET}`,
});

export const shortDate = (date: string): string => date.slice(5);
