import { messages } from '@omf-mes/i18n';

import type { PasswordChangeRequestBody } from './types';

const t = messages.passwordChange;

export const MIN_NEW_PASSWORD_LENGTH = 8;

export interface PasswordDraft {
  currentPassword: PasswordChangeRequestBody['currentPassword'];
  newPassword: PasswordChangeRequestBody['newPassword'];
  confirmPassword: string;
}

export const emptyPasswordDraft: PasswordDraft = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
};

export type PasswordFieldName = 'currentPassword' | 'newPassword' | 'confirmPassword';

export const PASSWORD_FIELD_NAMES: readonly PasswordFieldName[] = [
  'currentPassword',
  'newPassword',
  'confirmPassword',
];

export type PasswordFieldErrors = Partial<Record<PasswordFieldName, string>>;

const isEmpty = (value: string): boolean => value === '';

const newPasswordError = (draft: PasswordDraft): string | undefined => {
  if (isEmpty(draft.newPassword)) return t.validation.newRequired;

  if (draft.newPassword.length < MIN_NEW_PASSWORD_LENGTH) {
    return t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH);
  }

  return draft.newPassword === draft.currentPassword ? t.validation.sameAsCurrent : undefined;
};

const confirmPasswordError = (draft: PasswordDraft): string | undefined => {
  if (isEmpty(draft.confirmPassword)) return t.validation.confirmRequired;

  return draft.confirmPassword === draft.newPassword ? undefined : t.validation.confirmMismatch;
};

export const validatePasswordDraft = (draft: PasswordDraft): PasswordFieldErrors => {
  const errors: PasswordFieldErrors = {};

  if (isEmpty(draft.currentPassword)) errors.currentPassword = t.validation.currentRequired;

  const newPassword = newPasswordError(draft);
  const confirmPassword = confirmPasswordError(draft);

  if (newPassword !== undefined) errors.newPassword = newPassword;
  if (confirmPassword !== undefined) errors.confirmPassword = confirmPassword;

  return errors;
};

export const firstInvalidField = (errors: PasswordFieldErrors): PasswordFieldName | undefined =>
  PASSWORD_FIELD_NAMES.find((field) => errors[field] !== undefined);

export type RevealedErrors = Record<PasswordFieldName, boolean>;

export const NO_ERRORS_REVEALED: RevealedErrors = {
  currentPassword: false,
  newPassword: false,
  confirmPassword: false,
};

export const ALL_ERRORS_REVEALED: RevealedErrors = {
  currentPassword: true,
  newPassword: true,
  confirmPassword: true,
};

export const revealOnBlur = (
  revealed: RevealedErrors,
  draft: PasswordDraft,
  field: PasswordFieldName,
): RevealedErrors => ({
  ...revealed,
  [field]: revealed[field] || !isEmpty(draft[field]),
  confirmPassword:
    revealed.confirmPassword ||
    ((field === 'newPassword' || field === 'confirmPassword') && !isEmpty(draft.confirmPassword)),
});

export const hideResolved = (revealed: RevealedErrors, draft: PasswordDraft): RevealedErrors => {
  const errors = validatePasswordDraft(draft);

  return {
    currentPassword: revealed.currentPassword && errors.currentPassword !== undefined,
    newPassword: revealed.newPassword && errors.newPassword !== undefined,
    confirmPassword: revealed.confirmPassword && errors.confirmPassword !== undefined,
  };
};
