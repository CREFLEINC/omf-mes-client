export const MAX_PERIOD_DAYS = 31;

export interface DayPeriod {
  from: number;
  to: number;
}

export const startAt = (period: DayPeriod, from: number): DayPeriod => ({
  from,
  to: Math.max(Math.min(period.to, from), from - MAX_PERIOD_DAYS + 1),
});

export const endAt = (period: DayPeriod, to: number): DayPeriod => ({
  from: Math.min(Math.max(period.from, to), to + MAX_PERIOD_DAYS - 1),
  to,
});
