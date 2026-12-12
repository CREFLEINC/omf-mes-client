import type { DisposalDraft } from './types';

export interface DisposalAutoValues {
  issueType: string;
  sourceDocumentType: string;
  issuedDate: string;
  issuedTime: string;
  disposalPartnerId: string;
}

export const NO_DISPOSAL_AUTO_VALUES: DisposalAutoValues = {
  issueType: '',
  sourceDocumentType: '',
  issuedDate: '',
  issuedTime: '',
  disposalPartnerId: '',
};

const pick = (current: string, previous: string, next: string): string =>
  current === '' || current === previous ? next : current;

export const applyDisposalAutoFill = (
  draft: DisposalDraft,
  previous: DisposalAutoValues,
  next: DisposalAutoValues,
): DisposalDraft => ({
  ...draft,
  codes: {
    ...draft.codes,
    issueType: pick(draft.codes.issueType, previous.issueType, next.issueType),
    sourceDocumentType: pick(
      draft.codes.sourceDocumentType,
      previous.sourceDocumentType,
      next.sourceDocumentType,
    ),
  },
  issuedDate: pick(draft.issuedDate, previous.issuedDate, next.issuedDate),
  issuedTime: pick(draft.issuedTime, previous.issuedTime, next.issuedTime),
  disposalPartnerId: draft.isSelfDisposal
    ? draft.disposalPartnerId
    : pick(draft.disposalPartnerId, previous.disposalPartnerId, next.disposalPartnerId),
});

export const onlyOptionValue = (options: readonly { value: string }[]): string =>
  options.length === 1 ? (options[0]?.value ?? '') : '';
