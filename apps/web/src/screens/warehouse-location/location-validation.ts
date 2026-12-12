import { messages } from '@omf-mes/i18n';

import type { LocationFormValues } from './types';

const t = messages.warehouseLocation.validation;

export const LOCATION_FORM_FIELDS: readonly string[] = [
  'parentLocationId',
  'locationCode',
  'aliasName',
  'itemRestricted',
];

const ALIAS_MAX_LENGTH = 200;

export const validateLocation = (values: LocationFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.locationCode.trim() === '') {
    errors.locationCode = t.required;
  }

  if (values.aliasName.trim().length > ALIAS_MAX_LENGTH) {
    errors.aliasName = t.aliasTooLong(ALIAS_MAX_LENGTH);
  }

  return errors;
};
