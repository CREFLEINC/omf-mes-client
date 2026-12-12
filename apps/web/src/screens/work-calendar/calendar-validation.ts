import { messages } from '@omf-mes/i18n';

import type { CalendarFormValues } from './types';

const t = messages.workCalendar.validation;

export const CALENDAR_FORM_FIELDS: readonly string[] = ['calendarCode', 'calendarName'];

export const validateCalendar = (values: CalendarFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.calendarCode === '') {
    errors.calendarCode = t.required;
  } else if (values.calendarCode.trim() === '') {
    errors.calendarCode = t.codeBlank;
  }

  if (values.calendarName.trim() === '') {
    errors.calendarName = t.required;
  }

  return errors;
};
