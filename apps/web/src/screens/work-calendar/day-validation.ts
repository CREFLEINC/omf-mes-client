import { messages } from '@omf-mes/i18n';

import type { DayFormValues } from './types';

const t = messages.workCalendar.dayValidation;

export const DAY_FORM_FIELDS: readonly string[] = [
  'dayTypeCode',
  'startTime',
  'endTime',
  'reasonCode',
  'remarks',
];

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export const validateDay = (values: DayFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.dayTypeCode === '') {
    errors.dayTypeCode = t.dayTypeRequired;

    return errors;
  }

  if (values.dayTypeCode !== 'PARTIAL') return errors;

  const start = values.startTime.trim();
  const end = values.endTime.trim();

  if (start === '') errors.startTime = t.timesRequired;
  if (end === '') errors.endTime = t.timesRequired;
  if (start === '' || end === '') return errors;

  if (!TIME.test(start)) errors.startTime = t.timeFormat;
  if (!TIME.test(end)) errors.endTime = t.timeFormat;
  if (errors.startTime !== undefined || errors.endTime !== undefined) return errors;

  if (end <= start) errors.endTime = t.endAfterStart;

  return errors;
};
