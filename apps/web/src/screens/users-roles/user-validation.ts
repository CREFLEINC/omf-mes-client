import { messages } from '@omf-mes/i18n';

import { validateInitialPassword } from './initial-password';
import type { UserFormValues } from './types';

const t = messages.usersRoles.user.validation;

const LOGIN_ID_MAX = 100;
const USER_NAME_MAX = 200;
const EMAIL_MAX = 200;

export const USER_FORM_FIELDS: readonly string[] = [
  'loginId',
  'userName',
  'departmentId',
  'email',
  'phoneNumber',
  'statusCode',
];

export const USER_CREATE_FORM_FIELDS: readonly string[] = [
  ...USER_FORM_FIELDS,
  'password',
  'plantId',
];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const VN_MOBILE = /^84[35789][0-9]{8}$/;

export const normalizePhone = (value: string): string | null => {
  const compact = value.replace(/[\s-]/g, '');
  const national = compact.startsWith('+84')
    ? compact.slice(1)
    : compact.startsWith('0')
      ? `84${compact.slice(1)}`
      : compact;

  return VN_MOBILE.test(national) ? national : null;
};

export const formatPhone = (stored: string | null | undefined): string => {
  if (stored === null || stored === undefined) return '';
  if (!VN_MOBILE.test(stored)) return stored;

  const local = `0${stored.slice(2)}`;
  return `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}`;
};

export type UserFormMode = 'create' | 'edit';

export const validateUserForm = (
  values: UserFormValues,
  mode: UserFormMode,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (mode === 'create') {
    if (values.loginId === '') {
      errors.loginId = t.required;
    } else if (values.loginId.trim() === '') {
      errors.loginId = t.loginIdBlank;
    } else if (values.loginId.trim().length > LOGIN_ID_MAX) {
      errors.loginId = t.loginIdTooLong;
    }

    const passwordError = validateInitialPassword(values.password);
    if (passwordError !== undefined) {
      errors.password = passwordError;
    }

    if (values.plantId === '') {
      errors.plantId = t.required;
    }
  }

  if (values.userName === '') {
    errors.userName = t.required;
  } else if (values.userName.trim() === '') {
    errors.userName = t.userNameBlank;
  } else if (values.userName.trim().length > USER_NAME_MAX) {
    errors.userName = t.userNameTooLong;
  }

  if (values.email.trim() !== '') {
    if (!EMAIL.test(values.email.trim())) {
      errors.email = t.emailFormat;
    } else if (values.email.trim().length > EMAIL_MAX) {
      errors.email = t.emailTooLong;
    }
  }

  if (values.phoneNumber.trim() !== '' && normalizePhone(values.phoneNumber) === null) {
    errors.phoneNumber = t.phoneFormat;
  }

  return errors;
};
