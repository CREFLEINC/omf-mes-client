import { messages } from '@omf-mes/i18n';

import type { CodeGroupFormValues } from './types';

const t = messages.commonCode.codeGroup.validation;

const GROUP_CODE_MAX = 50;
const GROUP_NAME_MAX = 200;

export const CODE_GROUP_FORM_FIELDS: readonly string[] = ['groupCode', 'groupName', 'description'];

export const validateCodeGroupForm = (values: CodeGroupFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.groupCode === '') {
    errors.groupCode = t.required;
  } else if (values.groupCode.trim() === '') {
    errors.groupCode = t.groupCodeBlank;
  } else if (values.groupCode.trim().length > GROUP_CODE_MAX) {
    errors.groupCode = t.groupCodeTooLong;
  }

  if (values.groupName === '') {
    errors.groupName = t.required;
  } else if (values.groupName.trim() === '') {
    errors.groupName = t.groupNameBlank;
  } else if (values.groupName.trim().length > GROUP_NAME_MAX) {
    errors.groupName = t.groupNameTooLong;
  }

  return errors;
};
