import type { LoginRequestBody } from './types';

export const LOGIN_ID_MAX_LENGTH = 100;

export interface LoginDraft {
  loginId: LoginRequestBody['loginId'];
  password: LoginRequestBody['password'];
}

export const emptyLoginDraft: LoginDraft = { loginId: '', password: '' };

const isFilled = (value: string): boolean => value.trim() !== '';

const isPasswordFilled = (value: string): boolean => value !== '';

export const canSubmit = (draft: LoginDraft): boolean =>
  isFilled(draft.loginId) && isPasswordFilled(draft.password);

export type LoginField = keyof LoginDraft;

export const firstEmptyField = (draft: LoginDraft): LoginField | undefined => {
  if (canSubmit(draft)) return undefined;

  return isFilled(draft.loginId) ? 'password' : 'loginId';
};
