import type { components } from '@omf-mes/api-client';

export type WorkCalendar = components['schemas']['WorkCalendar'];

export interface CalendarFilters {
  q: string;
  includeInactive: boolean;
}

export interface CalendarFormValues {
  calendarCode: string;
  calendarName: string;
}

export interface DayFormValues {
  dayTypeCode: string;
  startTime: string;
  endTime: string;
  reasonCode: string;
  remarks: string;
}

export interface BulkFormValues {
  from: string;
  to: string;
  weekdays: number[];
  day: DayFormValues;
}
