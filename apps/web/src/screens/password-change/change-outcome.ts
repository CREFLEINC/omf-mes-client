import type { ErrorItem } from '@omf-mes/api-client';

import type { PasswordFieldErrors, PasswordFieldName } from './password-draft';

export type ChangeOutcome =
  | { kind: 'currentMismatch' }
  | { kind: 'invalid'; errors: ErrorItem[] }
  | { kind: 'network' }
  | { kind: 'unknown'; status: number };

export const NO_HTTP_STATUS = 0;

export const boundField = (outcome: ChangeOutcome): PasswordFieldName | null =>
  outcome.kind === 'currentMismatch' ? 'currentPassword' : null;

export const PASSWORD_FORM_FIELDS: readonly string[] = ['currentPassword', 'newPassword'];

export interface InvalidErrorSplit {
  fieldErrors: PasswordFieldErrors;
  bannerLines: string[];
}

const isFormField = (field: string | undefined): field is PasswordFieldName =>
  field !== undefined && PASSWORD_FORM_FIELDS.includes(field);

export const splitInvalidErrors = (errors: ErrorItem[]): InvalidErrorSplit => {
  const fieldErrors: PasswordFieldErrors = {};
  const bannerLines: string[] = [];

  for (const item of errors) {
    const message = item.message.trim();

    if (message === '') continue;

    if (item.scope === 'field' && isFormField(item.field)) {
      fieldErrors[item.field] ??= message;
      continue;
    }

    bannerLines.push(message);
  }

  return { fieldErrors, bannerLines };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isErrorItem = (value: unknown): value is ErrorItem =>
  isRecord(value) &&
  (value.scope === 'field' || value.scope === 'screen') &&
  typeof value.code === 'string' &&
  typeof value.message === 'string';

const readErrorItems = (body: unknown): ErrorItem[] | null => {
  if (!isRecord(body) || !Array.isArray(body.errors)) return null;
  if (body.errors.length === 0 || !body.errors.every(isErrorItem)) return null;

  return body.errors;
};

export const toChangeOutcome = (status: number, body: unknown): ChangeOutcome => {
  if (status === NO_HTTP_STATUS) return { kind: 'network' };

  if (status === 401) return { kind: 'currentMismatch' };

  if (status === 400) {
    const errors = readErrorItems(body);

    return errors === null ? { kind: 'unknown', status } : { kind: 'invalid', errors };
  }

  return { kind: 'unknown', status };
};
