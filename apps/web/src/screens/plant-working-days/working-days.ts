import type { components } from '@omf-mes/api-client';

type OperationPolicy = components['schemas']['OperationPolicy'];

export type WeeklyWorkingDays = 5 | 6;

export const DEFAULT_WORKING_DAYS: WeeklyWorkingDays = 5;

export const WORKING_DAYS_POLICY_CODE = 'WEEKLY_WORKING_DAYS';

const toDate = (iso: string): Date => new Date(`${iso}T12:00:00Z`);
const toIso = (date: Date): string => date.toISOString().slice(0, 10);

export const dayOfWeek = (iso: string): number => toDate(iso).getUTCDay();

export const addDays = (iso: string, days: number): string => {
  const date = toDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIso(date);
};

export const isWorkingDay = (iso: string, days: WeeklyWorkingDays): boolean => {
  const dow = dayOfWeek(iso);
  return dow !== 0 && (days === 6 || dow !== 6);
};

export const offDays = (days: WeeklyWorkingDays): number[] => (days === 5 ? [6, 0] : [0]);

export const previousWorkingDay = (
  productionDate: string,
  days: WeeklyWorkingDays,
): { date: string; skipped: string[] } => {
  const skipped: string[] = [];
  let date = addDays(productionDate, -1);
  while (!isWorkingDay(date, days)) {
    skipped.push(date);
    date = addDays(date, -1);
  }
  return { date, skipped };
};

export const nextMonday = (today: string): string => {
  const ahead = (8 - dayOfWeek(today)) % 7 || 7;
  return addDays(today, ahead);
};

export const todayIn = (timeZone: string | undefined, now: Date = new Date()): string => {
  const local = (): string => {
    const pad = (value: number) => String(value).padStart(2, '0');
    return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  };
  if (timeZone === undefined || timeZone === '') return local();
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return local();
  }
};

export const currentPolicy = (
  policies: readonly OperationPolicy[],
  plantId: number,
  today: string,
): OperationPolicy | undefined =>
  policies
    .filter(
      (policy) =>
        policy.plantId === plantId &&
        (policy.itemId ?? null) === null &&
        (policy.processId ?? null) === null &&
        policy.effectiveFrom <= today &&
        (policy.effectiveTo === undefined ||
          policy.effectiveTo === null ||
          policy.effectiveTo >= today),
    )
    .sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom))[0];

export const toWorkingDays = (value: number | null | undefined): WeeklyWorkingDays =>
  value === 6 ? 6 : DEFAULT_WORKING_DAYS;

export const sameDayPolicy = (
  policies: readonly OperationPolicy[],
  plantId: number,
  today: string,
): OperationPolicy | undefined =>
  policies.find(
    (policy) =>
      policy.plantId === plantId &&
      (policy.itemId ?? null) === null &&
      (policy.processId ?? null) === null &&
      policy.effectiveFrom === today,
  );
