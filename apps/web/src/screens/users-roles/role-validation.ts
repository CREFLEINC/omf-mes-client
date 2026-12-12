import { messages } from '@omf-mes/i18n';

import type { RoleFormValues } from './types';

const t = messages.usersRoles.role.validation;

const ROLE_CODE_MAX = 50;
const ROLE_NAME_MAX = 200;

export const ROLE_FORM_FIELDS: readonly string[] = ['roleCode', 'roleName', 'description'];

export const validateRoleForm = (values: RoleFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.roleCode === '') {
    errors.roleCode = t.required;
  } else if (values.roleCode.trim() === '') {
    errors.roleCode = t.roleCodeBlank;
  } else if (values.roleCode.trim().length > ROLE_CODE_MAX) {
    errors.roleCode = t.roleCodeTooLong;
  }

  if (values.roleName === '') {
    errors.roleName = t.required;
  } else if (values.roleName.trim() === '') {
    errors.roleName = t.roleNameBlank;
  } else if (values.roleName.trim().length > ROLE_NAME_MAX) {
    errors.roleName = t.roleNameTooLong;
  }

  return errors;
};
