import type { ReturnDraft } from './types';

export interface ReturnAutoValues {
  supplier: string;
  issueType: string;
  sourceDocumentType: string;
  destinationType: string;
  issuedDate: string;
  issuedTime: string;
}

export const NO_RETURN_AUTO_VALUES: ReturnAutoValues = {
  supplier: '',
  issueType: '',
  sourceDocumentType: '',
  destinationType: '',
  issuedDate: '',
  issuedTime: '',
};

const pick = (current: string, previous: string, next: string): string =>
  current === '' || current === previous ? next : current;

export const applyReturnAutoFill = (
  draft: ReturnDraft,
  previous: ReturnAutoValues,
  next: ReturnAutoValues,
): ReturnDraft => ({
  ...draft,
  supplier: pick(draft.supplier, previous.supplier, next.supplier),
  codes: {
    ...draft.codes,
    issueType: pick(draft.codes.issueType, previous.issueType, next.issueType),
    sourceDocumentType: pick(
      draft.codes.sourceDocumentType,
      previous.sourceDocumentType,
      next.sourceDocumentType,
    ),
    destinationType: pick(
      draft.codes.destinationType,
      previous.destinationType,
      next.destinationType,
    ),
  },
  issuedDate: pick(draft.issuedDate, previous.issuedDate, next.issuedDate),
  issuedTime: pick(draft.issuedTime, previous.issuedTime, next.issuedTime),
});

export const onlyOptionValue = (options: readonly { value: string }[]): string =>
  options.length === 1 ? (options[0]?.value ?? '') : '';

export const SUPPLIER_RETURN_ISSUE_TYPE_CODE = 'SUPPLIER_RETURN';
