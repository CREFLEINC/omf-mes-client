import type { components } from '@omf-mes/api-client';

import type { CalendarFormValues, DayFormValues, WorkCalendar } from './types';

type WorkCalendarCreate = components['schemas']['WorkCalendarCreate'];
type WorkCalendarUpdate = components['schemas']['WorkCalendarUpdate'];

export const formValuesFrom = (calendar: WorkCalendar): CalendarFormValues => ({
  calendarCode: calendar.calendarCode,
  calendarName: calendar.calendarName,
});

export const emptyFormValues = (): CalendarFormValues => ({
  calendarCode: '',
  calendarName: '',
});

export const toCalendarUpdate = (
  values: CalendarFormValues,
  codeEditable: boolean,
): WorkCalendarUpdate => ({
  ...(codeEditable ? { calendarCode: values.calendarCode.trim() } : {}),
  calendarName: values.calendarName.trim(),
});

export const toCalendarCreate = (values: CalendarFormValues): WorkCalendarCreate => ({
  calendarCode: values.calendarCode.trim(),
  calendarName: values.calendarName.trim(),
});

type WorkCalendarDay = components['schemas']['WorkCalendarDay'];

export const dayFormValuesFrom = (day: WorkCalendarDay | undefined): DayFormValues => ({
  dayTypeCode: day?.dayTypeCode ?? '',
  startTime: day?.startTime ?? '',
  endTime: day?.endTime ?? '',
  reasonCode: day?.reasonCode ?? '',
  remarks: day?.remarks ?? '',
});

export const toDayUpdate = (calendarDate: string, values: DayFormValues): WorkCalendarDay => {
  const onPartial = values.dayTypeCode === 'PARTIAL';

  return {
    calendarDate,
    dayTypeCode: values.dayTypeCode as WorkCalendarDay['dayTypeCode'],
    startTime: onPartial ? blankToNull(values.startTime) : null,
    endTime: onPartial ? blankToNull(values.endTime) : null,
    reasonCode: blankToNull(values.reasonCode),
    remarks: blankToNull(values.remarks),
  };
};

const blankToNull = (value: string): string | null => (value.trim() === '' ? null : value.trim());
