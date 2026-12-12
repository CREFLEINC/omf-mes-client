import type { components } from '@omf-mes/api-client';

import type { LoginDraft } from './login-draft';
import type { LoginFailure, Session } from './types';

type ErrorResponse = components['schemas']['ErrorResponse'];

const BASE_DRAFT: LoginDraft = {
  loginId: 'SYN-LOGIN-01',
  password: 'SYN-PW-VALUE-01',
};

export const loginDraftFixture = (overrides: Partial<LoginDraft> = {}): LoginDraft => ({
  ...BASE_DRAFT,
  ...overrides,
});

const BASE_SESSION: Session = {
  userId: 8101,
  loginId: 'SYN-LOGIN-01',
  userName: '합성 사용자 가',
  departmentId: 8201,
  lastLoginAt: '2026-08-17T09:12:00+09:00',
  scopes: [{ businessUnitId: 8301, plantId: 8401 }],
  mustChangePassword: false,
  roles: ['SYN_ROLE_A'],
};

export const sessionBody = (overrides: Partial<Session> = {}): Session => ({
  ...BASE_SESSION,
  ...overrides,
});

const BASE_FAILURE: LoginFailure = {
  message: '합성 실패 문구입니다.',
};

export const loginFailureBody = (overrides: Partial<LoginFailure> = {}): LoginFailure => ({
  ...BASE_FAILURE,
  ...overrides,
});

export const errorResponseBody = (overrides: Partial<ErrorResponse> = {}): ErrorResponse => ({
  errors: [{ scope: 'screen', code: 'SYN_CODE_A', message: '합성 오류 문구입니다.' }],
  ...overrides,
});

export const fieldErrorResponseBody = (field = 'password'): ErrorResponse => ({
  errors: [{ scope: 'field', field, code: 'SYN_CODE_B', message: '합성 칸 오류 문구입니다.' }],
});
