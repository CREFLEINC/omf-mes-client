import { messages } from '@omf-mes/i18n';

import type { DepartmentFormValues } from './types';

const t = messages.commonCode.department.validation;

const DEPARTMENT_CODE_MAX = 50;
const DEPARTMENT_NAME_MAX = 200;

export const DEPARTMENT_FORM_FIELDS: readonly string[] = [
  'departmentCode',
  'departmentName',
  'parentDepartmentId',
  'businessUnitId',
];

export const validateDepartmentForm = (values: DepartmentFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.departmentCode === '') {
    errors.departmentCode = t.required;
  } else if (values.departmentCode.trim() === '') {
    errors.departmentCode = t.departmentCodeBlank;
  } else if (values.departmentCode.trim().length > DEPARTMENT_CODE_MAX) {
    errors.departmentCode = t.departmentCodeTooLong;
  }

  if (values.departmentName === '') {
    errors.departmentName = t.required;
  } else if (values.departmentName.trim() === '') {
    errors.departmentName = t.departmentNameBlank;
  } else if (values.departmentName.trim().length > DEPARTMENT_NAME_MAX) {
    errors.departmentName = t.departmentNameTooLong;
  }

  return errors;
};
