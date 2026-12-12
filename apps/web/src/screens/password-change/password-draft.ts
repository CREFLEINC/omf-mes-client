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

export type PasswordFieldErrors = Partial<Record<PasswordFieldName, string>>;

const isEmpty = (value: string): boolean => value === '';

export const validatePasswordDraft = (draft: PasswordDraft): PasswordFieldErrors => {
  const errors: PasswordFieldErrors = {};

  if (!isEmpty(draft.newPassword)) {
    if (draft.newPassword.length < MIN_NEW_PASSWORD_LENGTH) {
      errors.newPassword = t.validation.tooShort(MIN_NEW_PASSWORD_LENGTH);
    } else if (draft.newPassword === draft.currentPassword) {
      errors.newPassword = t.validation.sameAsCurrent;
    }
  }

  if (
    !isEmpty(draft.newPassword) &&
    !isEmpty(draft.confirmPassword) &&
    draft.newPassword !== draft.confirmPassword
  ) {
    errors.confirmPassword = t.validation.confirmMismatch;
    errors.newPassword ??= t.validation.confirmMismatch;
  }

  return errors;
};

const isComplete = (draft: PasswordDraft): boolean =>
  !isEmpty(draft.currentPassword) && !isEmpty(draft.newPassword) && !isEmpty(draft.confirmPassword);

export const canSubmit = (draft: PasswordDraft): boolean =>
  isComplete(draft) && Object.keys(validatePasswordDraft(draft)).length === 0;

export const submitDisabledReason = (draft: PasswordDraft): string | undefined => {
  if (canSubmit(draft)) return undefined;

  return isComplete(draft) ? t.actionReasons.invalid : t.actionReasons.incomplete;
};
