import { messages } from '@omf-mes/i18n';

import type { PostApproval, Submission } from './approval-progress';
import {
  canChooseDisposalPartner,
  isRequiredCodeListPending,
  REQUIRED_CODE_KEYS,
  type CodeOptionSets,
  type DisposalPartnerCondition,
} from './code-options';
import type { DisposalReadyState } from './disposal-selection';
import { readDisposalDestination } from './issue-request';
import { readReason } from './reason-draft';
import type { DisposalCodeKey, DisposalDraft } from './types';

const t = messages.disposalIssue;

export const CODE_MAX = 50;

export const CODE_FIELD_NAMES: Record<DisposalCodeKey, string> = {
  issueType: 'issueTypeCode',
  sourceDocumentType: 'sourceDocumentTypeCode',
  reason: 'reasonCode',
};

export const DISPOSAL_FORM_FIELDS: readonly string[] = [
  ...Object.values(CODE_FIELD_NAMES),
  'issuedAt',
  'remarks',
  'destinationId',
];

export const SUBMIT_FORM_FIELDS: readonly string[] = ['reason'];

export const POST_FORM_FIELDS: readonly string[] = [];

const isBlank = (value: string): boolean => value.trim() === '';

export interface DisposalGateInput {
  codeOptions: CodeOptionSets;
  draft: DisposalDraft;
  selection: DisposalReadyState;
  disposalPartner: DisposalPartnerCondition;
  requestedLots?: { isPending: boolean; isError: boolean };
}

export const disposalBlockReason = (input: DisposalGateInput): string | null => {
  if (isRequiredCodeListPending(input.codeOptions)) return t.actionReasons.codeListPending;
  if (input.selection.kind === 'blocked') return input.selection.reason;
  if (input.requestedLots?.isPending) return t.actionReasons.requestedLotsPending;
  if (input.requestedLots?.isError) return t.actionReasons.requestedLotsFailed;
  if (REQUIRED_CODE_KEYS.some((key) => isBlank(input.draft.codes[key]))) {
    return t.actionReasons.needsCodes;
  }
  if (input.draft.issuedDate === '') return t.actionReasons.needsIssuedDate;
  if (input.draft.issuedTime === '') return t.actionReasons.needsIssuedTime;

  if (readDisposalDestination(input.draft) === null) {
    if (canChooseDisposalPartner(input.disposalPartner)) {
      return t.actionReasons.needsDisposalDestination;
    }

    return input.disposalPartner === 'rolePending'
      ? t.actionReasons.disposalPartnerPending
      : t.actionReasons.disposalPartnerUnavailable;
  }

  if (readReason(input.draft.reason).kind === 'empty') return t.actionReasons.needsReason;

  return null;
};

export interface ResubmitGateInput {
  submission: Submission['kind'];
  isRejected: boolean;
  reason: string;
}

export const resubmitBlockReason = (input: ResubmitGateInput): string | null => {
  if (input.submission === 'submitted' && !input.isRejected) {
    return t.actionReasons.alreadySubmitted;
  }
  if (input.submission === 'unusable') return t.actionReasons.submissionUnknown;
  if (readReason(input.reason).kind === 'empty') return t.actionReasons.needsReason;

  return null;
};

export interface PostGateInput {
  isCancelled: boolean;
  isCancelRequested: boolean;
  isPosted: boolean;
  submission: Submission['kind'];
  approval: PostApproval;
}

export const postBlockReason = (input: PostGateInput): string | null => {
  if (input.isCancelled) return t.actionReasons.postCancelled;
  if (input.isCancelRequested) return t.actionReasons.postCancelRequested;
  if (input.submission === 'notSubmitted') return t.actionReasons.postNeedsSubmission;
  if (input.isPosted) return t.actionReasons.alreadyPosted;
  if (input.approval.kind === 'notApproved') return t.actionReasons.postNotApproved;

  return null;
};

export const validateDisposalDraft = (draft: DisposalDraft): Record<string, string> => {
  const errors: Record<string, string> = {};

  for (const [key, field] of Object.entries(CODE_FIELD_NAMES) as [DisposalCodeKey, string][]) {
    if (draft.codes[key].trim().length > CODE_MAX) {
      errors[field] = t.errors.codeTooLong(CODE_MAX);
    }
  }

  if (readReason(draft.reason).kind === 'empty') errors.reason = t.errors.reasonRequired;

  return errors;
};
