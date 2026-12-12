
export interface CycleSpec {
  cycleTypeCode: string;
  cycleInterval: number;
  cycleBaseDate?: string | null;
}

interface CivilDate {
  year: number;
  month: number;
  day: number;
}

const parse = (value: string): CivilDate | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value.trim());

  if (match === null) return null;

  const [, year, month, day] = match;

  return { year: Number(year), month: Number(month), day: Number(day) };
};

const format = ({ year, month, day }: CivilDate): string =>
  `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

const utc = ({ year, month, day }: CivilDate): number => Date.UTC(year, month - 1, day);

const daysBetween = (from: CivilDate, to: CivilDate): number =>
  Math.floor((utc(to) - utc(from)) / 86_400_000);

const monthsBetween = (from: CivilDate, to: CivilDate): number =>
  (to.year - from.year) * 12 + (to.month - from.month);

const lastDayOfMonth = (year: number, month: number): number =>
  new Date(Date.UTC(year, month, 0)).getUTCDate();

const addMonths = (base: CivilDate, months: number): CivilDate => {
  const zero = base.year * 12 + (base.month - 1) + months;
  const year = Math.floor(zero / 12);
  const month = (zero % 12) + 1;

  return { year, month, day: Math.min(base.day, lastDayOfMonth(year, month)) };
};

const addDays = (base: CivilDate, days: number): CivilDate => {
  const moved = new Date(utc(base) + days * 86_400_000);

  return {
    year: moved.getUTCFullYear(),
    month: moved.getUTCMonth() + 1,
    day: moved.getUTCDate(),
  };
};

const monthlyWindowStart = (base: CivilDate, now: CivilDate, step: number): CivilDate => {
  let count = Math.floor(monthsBetween(base, now) / step);

  while (count > 0 && utc(addMonths(base, count * step)) > utc(now)) count -= 1;
  while (utc(addMonths(base, (count + 1) * step)) <= utc(now)) count += 1;

  return addMonths(base, Math.max(count, 0) * step);
};

export const cycleWindowStart = (spec: CycleSpec, today: string): string => {
  const now = parse(today);

  if (now === null) return today;

  const base = spec.cycleBaseDate == null ? null : parse(spec.cycleBaseDate);
  const interval = Number.isInteger(spec.cycleInterval) ? spec.cycleInterval : 0;

  if (base === null || interval < 1) return format(now);

  if (utc(base) > utc(now)) return format(base);

  switch (spec.cycleTypeCode.trim()) {
    case 'DAY':
      return format(addDays(base, Math.floor(daysBetween(base, now) / interval) * interval));

    case 'WEEK': {
      const step = interval * 7;

      return format(addDays(base, Math.floor(daysBetween(base, now) / step) * step));
    }

    case 'MONTH':
      return format(monthlyWindowStart(base, now, interval));

    case 'YEAR':
      return format(monthlyWindowStart(base, now, interval * 12));

    default:
      return format(now);
  }
};
