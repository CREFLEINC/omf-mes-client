import { messages } from '@omf-mes/i18n';

const t = messages.usersRoles.user.validation;

export const INITIAL_PASSWORD_MIN_LENGTH = 8;

const HAS_DIGIT = /\d/;

const HAS_ALPHA = /[A-Za-z]/;

export const FALLBACK_INITIAL_PASSWORD = 'Crefle2026';

export const defaultInitialPassword = (): string => {
  const configured: unknown = import.meta.env.VITE_DEFAULT_INITIAL_PASSWORD;
  return typeof configured === 'string' && configured !== ''
    ? configured
    : FALLBACK_INITIAL_PASSWORD;
};

export const validateInitialPassword = (value: string): string | undefined => {
  if (value === '') return t.required;

  const isStrongEnough =
    value.length >= INITIAL_PASSWORD_MIN_LENGTH && HAS_DIGIT.test(value) && HAS_ALPHA.test(value);

  return isStrongEnough ? undefined : t.initialPasswordWeak(INITIAL_PASSWORD_MIN_LENGTH);
};
