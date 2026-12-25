import { PLANT_UTC_OFFSET, plantToday, toPlantDateTimeParts } from '../../patterns/plant-time';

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

export type PeriodUnit = 'week' | 'month' | 'custom';

export interface UnitPeriod extends Period {
  unit: PeriodUnit;
}

export const calendarWeek = (date: string = plantToday()): UnitPeriod => {
  const from = addDays(date, -((new Date(utcOf(date)).getUTCDay() + 6) % 7));

  return { unit: 'week', from, to: addDays(from, 6) };
};

export const calendarMonth = (date: string = plantToday()): UnitPeriod => {
  const from = `${date.slice(0, 7)}-01`;
  const nextMonth = `${addDays(from, 31).slice(0, 7)}-01`;

  return { unit: 'month', from, to: addDays(nextMonth, -1) };
};

export const recentWeek = (): UnitPeriod => ({ unit: 'custom', ...weekPeriod() });

export const stepPeriod = (period: UnitPeriod, step: -1 | 1): UnitPeriod => {
  const next = step === 1 ? addDays(period.to, 1) : addDays(period.from, -1);

  return period.unit === 'month' ? calendarMonth(next) : calendarWeek(next);
};

const plantDateOf = (value: string): string | null =>
  value.length === 10 ? value : (toPlantDateTimeParts(value)?.date ?? null);

export const isInPeriod = (value: string | null | undefined, period: Period | null): boolean => {
  if (period === null) return true;
  const date = value == null ? null : plantDateOf(value);

  return date !== null && period.from <= date && date <= period.to;
};
