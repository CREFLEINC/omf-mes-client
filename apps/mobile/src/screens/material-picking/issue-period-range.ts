export const MAX_PERIOD_DAYS = 31;

export interface IssuePeriod {
  from: number;
  to: number;
}

export const startAt = (period: IssuePeriod, from: number): IssuePeriod => ({
  from,
  to: Math.max(Math.min(period.to, from), from - MAX_PERIOD_DAYS + 1),
});

export const endAt = (period: IssuePeriod, to: number): IssuePeriod => ({
  from: Math.min(Math.max(period.from, to), to + MAX_PERIOD_DAYS - 1),
  to,
});
