import { messages } from '@omf-mes/i18n';
import { createContext, useContext } from 'react';

import { formatDateRange } from '../../patterns/date-display';
import type { DashboardFilterQuery } from './filters';

export const SingleDayContext = createContext(true);

export const useSingleDay = (): boolean => useContext(SingleDayContext);

const q = messages.dashboard.quality;

export const usePeriodTags = () =>
  useSingleDay()
    ? {
        month: q.tagMonth,
        monthTotal: q.tagMonthTotal,
        today: q.tagToday,
        recent: q.dailyRecent,
        prev: q.prevMonth,
        prevMissing: q.prevMissing,
        flat: q.deltaFlat,
      }
    : {
        month: q.tagPeriod,
        monthTotal: q.tagPeriod,
        today: q.tagPeriod,
        recent: q.tagPeriod,
        prev: q.prevPeriod,
        prevMissing: q.prevMissingPeriod,
        flat: q.deltaFlatPeriod,
      };

export const FilterQueryContext = createContext<DashboardFilterQuery>({});

export interface PeriodRange {
  baseDate: string;
  dateFrom: string | null;
  dateTo: string | null;
}

export const PeriodRangeContext = createContext<PeriodRange | null>(null);

const shiftDays = (date: string, days: number): string => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

export const periodRangeTitle = (tag: string, range: PeriodRange): string | null => {
  const base = range.baseDate;
  const span = (from: string, to: string): string => `${tag}: ${formatDateRange(from, to)}`;
  if (tag === q.tagToday) return `${tag}: ${base}`;
  if (tag === q.tagMonth || tag === q.tagMonthTotal) return span(`${base.slice(0, 8)}01`, base);
  if (tag === q.dailyRecent) return span(shiftDays(base, -8), base);
  if (tag === q.tagPeriod && range.dateFrom !== null && range.dateTo !== null) {
    return span(range.dateFrom, range.dateTo);
  }
  return null;
};

export const usePeriodRangeTitle = (tag: string): string | null => {
  const range = useContext(PeriodRangeContext);
  return range === null ? null : periodRangeTitle(tag, range);
};
