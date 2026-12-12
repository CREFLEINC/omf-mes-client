import { messages } from '@omf-mes/i18n';

import { REQUIRED_CODE_KEYS } from './code-options';
import type { ReturnReadyState } from './return-selection';
import type { ReturnCodeKey, ReturnDraft } from './types';

const t = messages.supplierReturn;

export const CODE_MAX = 50;

export const CODE_FIELD_NAMES: Record<ReturnCodeKey, string> = {
  issueType: 'issueTypeCode',
  sourceDocumentType: 'sourceDocumentTypeCode',
  destinationType: 'destinationTypeCode',
  reason: 'reasonCode',
};

export const RETURN_FORM_FIELDS: readonly string[] = [
  ...Object.values(CODE_FIELD_NAMES),
  'destinationId',
  'issuedAt',
  'remarks',
];

export interface ReturnGateInput {
  isCodeListPending: boolean;
  draft: ReturnDraft;
  selection: ReturnReadyState;
}

const isBlank = (value: string): boolean => value.trim() === '';

export const returnBlockReason = (input: ReturnGateInput): string | null => {
  if (input.isCodeListPending) return t.actionReasons.codeListPending;
  if (input.selection.kind === 'blocked') return input.selection.reason;
  if (input.draft.supplier === '') return t.actionReasons.needsSupplier;
  if (REQUIRED_CODE_KEYS.some((key) => isBlank(input.draft.codes[key]))) {
    return t.actionReasons.needsCodes;
  }
  if (input.draft.issuedDate === '') return t.actionReasons.needsIssuedDate;
  if (input.draft.issuedTime === '') return t.actionReasons.needsIssuedTime;

  return null;
};

export const validateReturnDraft = (draft: ReturnDraft): Record<string, string> => {
  const errors: Record<string, string> = {};

  for (const [key, field] of Object.entries(CODE_FIELD_NAMES) as [ReturnCodeKey, string][]) {
    if (draft.codes[key].trim().length > CODE_MAX) {
      errors[field] = t.errors.codeTooLong(CODE_MAX);
    }
  }

  return errors;
};
