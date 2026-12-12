import type { ConflictCause } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export type ConfirmFailureKind =
  'already-confirmed' | 'cancel-in-progress' | 'version-conflict' | 'lock-unavailable' | 'unknown';

export interface ConfirmOutcome {
  shipmentId: number;
  shipmentNo: string;
  failure: ConfirmFailureKind | null;
  conflictCause?: ConflictCause;
}

export interface ConfirmSummary {
  outcomes: ConfirmOutcome[];
  confirmed: number;
  failed: number;
}

export const summarizeOutcomes = (outcomes: readonly ConfirmOutcome[]): ConfirmSummary => {
  const failed = outcomes.filter((outcome) => outcome.failure !== null).length;
  return { outcomes: [...outcomes], confirmed: outcomes.length - failed, failed };
};

export const toFailureKind = (status: number, code: string | undefined): ConfirmFailureKind => {
  if (code === 'ALREADY_CONFIRMED') return 'already-confirmed';
  if (code === 'CANCEL_IN_PROGRESS') return 'cancel-in-progress';
  if (code === 'VERSION_CONFLICT') return 'version-conflict';
  if (status === 412) return 'version-conflict';

  return 'unknown';
};

export const failureReason = (kind: ConfirmFailureKind, conflictCause?: ConflictCause): string => {
  const t = messages.shipmentConfirm.result.reasons;

  switch (kind) {
    case 'already-confirmed':
      return t.alreadyConfirmed;
    case 'cancel-in-progress':
      return t.cancelInProgress;
    case 'version-conflict':
      return conflictCause === undefined ? t.versionConflict : messages.conflict[conflictCause];
    case 'lock-unavailable':
      return t.lockUnavailable;
    default:
      return t.unknown;
  }
};

export const summaryMessage = (summary: ConfirmSummary): string => {
  const t = messages.shipmentConfirm.result;

  if (summary.failed === 0) return t.allConfirmed(summary.confirmed);
  if (summary.confirmed === 0) return t.allFailed(summary.failed);

  return t.partial(summary.confirmed, summary.failed);
};

export const retryableIds = (summary: ConfirmSummary): number[] =>
  summary.outcomes
    .filter((outcome) => outcome.failure !== null && outcome.failure !== 'already-confirmed')
    .map((outcome) => outcome.shipmentId);
