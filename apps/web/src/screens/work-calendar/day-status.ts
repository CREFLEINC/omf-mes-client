import type { components } from '@omf-mes/api-client';

import { formatDateRange, formatTimeOfDay } from '../../patterns/date-display';

export type WorkCalendarDay = components['schemas']['WorkCalendarDay'];

export type DayStatus = 'unset' | 'working' | 'holiday' | 'partial';

export const dayStatusOf = (day: WorkCalendarDay | undefined): DayStatus => {
  if (day === undefined) return 'unset';

  switch (day.dayTypeCode) {
    case 'WORKING':
      return 'working';
    case 'HOLIDAY':
      return 'holiday';
    case 'PARTIAL':
      return 'partial';
  }
};

export const byDate = (items: readonly WorkCalendarDay[]): Map<string, WorkCalendarDay> =>
  new Map(items.map((item) => [item.calendarDate, item]));

export const partialHours = (day: WorkCalendarDay | undefined): string | null => {
  if (day === undefined) return null;

  const start = day.startTime;
  const end = day.endTime;

  if (start === null || start === undefined || start === '') return null;
  if (end === null || end === undefined || end === '') return null;

  return formatDateRange(formatTimeOfDay(start), formatTimeOfDay(end));
};
