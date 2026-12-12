import type { components } from '@omf-mes/api-client';

import type { PasswordDraft } from './password-draft';

const BASE_DRAFT: PasswordDraft = {
  currentPassword: 'SYN-CURRENT-01',
  newPassword: 'SYN-NEXT-0001',
  confirmPassword: 'SYN-NEXT-0001',
};

export const passwordDraftFixture = (overrides: Partial<PasswordDraft> = {}): PasswordDraft => ({
  ...BASE_DRAFT,
  ...overrides,
});

type ErrorResponse = components['schemas']['ErrorResponse'];

export const currentMismatchBody = (overrides: Partial<ErrorResponse> = {}): ErrorResponse => ({
  errors: [{ scope: 'screen', code: 'SYN_CODE_A', message: '합성 실패 문구입니다.' }],
  ...overrides,
});

export const mismatchBodyWithAttemptsHint = (): ErrorResponse & { remainingAttempts: number } => ({
  ...currentMismatchBody(),
  remainingAttempts: 3,
});

export const fieldErrorBody = (
  field = 'currentPassword',
  message = '합성 칸 오류 문구입니다.',
): ErrorResponse => ({
  errors: [{ scope: 'field', field, code: 'SYN_CODE_B', message }],
});

export const errorItemsBody = (items: ErrorResponse['errors']): ErrorResponse => ({
  errors: items,
});
