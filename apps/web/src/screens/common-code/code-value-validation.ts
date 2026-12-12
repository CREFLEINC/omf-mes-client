import { messages } from '@omf-mes/i18n';

import type { CodeValueFormValues } from './code-value-types';

const t = messages.commonCode.codeValue.validation;

const CODE_MAX = 50;
const CODE_NAME_MAX = 200;

const INTEGER = /^-?\d+$/;

export const CODE_VALUE_FORM_FIELDS: readonly string[] = [
  'code',
  'codeName',
  'displayOrder',
  'effectiveFrom',
  'effectiveTo',
];

export const validateCodeValueForm = (values: CodeValueFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.code === '') {
    errors.code = t.required;
  } else if (values.code.trim() === '') {
    errors.code = t.codeBlank;
  } else if (values.code.trim().length > CODE_MAX) {
    errors.code = t.codeTooLong;
  }

  if (values.codeName === '') {
    errors.codeName = t.required;
  } else if (values.codeName.trim() === '') {
    errors.codeName = t.codeNameBlank;
  } else if (values.codeName.trim().length > CODE_NAME_MAX) {
    errors.codeName = t.codeNameTooLong;
  }

  if (values.displayOrder === '') {
    errors.displayOrder = t.required;
  } else if (!INTEGER.test(values.displayOrder.trim())) {
    errors.displayOrder = t.displayOrderInvalid;
  }

  if (
    values.effectiveFrom !== '' &&
    values.effectiveTo !== '' &&
    values.effectiveTo < values.effectiveFrom
  ) {
    errors.effectiveFrom = t.effectiveRangeReversed;
    errors.effectiveTo = t.effectiveRangeReversed;
  }

  return errors;
};
