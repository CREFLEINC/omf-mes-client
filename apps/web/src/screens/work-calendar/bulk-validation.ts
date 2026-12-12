import { messages } from '@omf-mes/i18n';

import type { BulkFormValues } from './types';

const t = messages.workCalendar.bulkValidation;

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const validateBulkRange = (values: BulkFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};
  const from = values.from.trim();
  const to = values.to.trim();

  if (from === '') errors.from = t.rangeRequired;
  if (to === '') errors.to = t.rangeRequired;
  if (from === '' || to === '') return errors;

  if (!DATE.test(from)) errors.from = t.dateFormat;
  if (!DATE.test(to)) errors.to = t.dateFormat;
  if (errors.from !== undefined || errors.to !== undefined) return errors;

  if (to < from) errors.to = t.endAfterStart;

  return errors;
};
