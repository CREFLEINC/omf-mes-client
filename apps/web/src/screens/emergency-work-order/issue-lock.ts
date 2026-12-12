import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { ExpansionState } from './expansion';
import type { PendingWorkOrder } from './mutations';
import { isEmergencyTypeCodeKnown } from './work-order-type';

export interface IssueLockInput {
  isIssuing: boolean;
  pending: PendingWorkOrder | null;
  issueError: ApiError | null;
  isCreateUncertain?: boolean;
  expansion: ExpansionState;
  isInputComplete: boolean;
  typeCode?: string;
  isPlanlessIssueOpen?: boolean;
}

export interface IssueLock {
  reason: string | undefined;
  isUncertain: boolean;
  canRetryRelease: boolean;
}

const HTTP_SERVER_ERROR = 500;

const isUnknownOutcome = (error: ApiError | null): boolean =>
  error !== null &&
  (error.kind === 'network' || (error.kind === 'http' && error.status >= HTTP_SERVER_ERROR));

const isForbiddenIssue = (error: ApiError | null): boolean => error !== null && isForbidden(error);

const expansionReason = (state: ExpansionState): string | undefined => {
  const t = messages.emergencyWorkOrder.lock;

  switch (state.kind) {
    case 'ready':
      return undefined;
    case 'idle':
      return t.itemNotChosen;
    case 'loading':
      return t.expansionLoading;
    case 'error':
      return t.expansionError;
    case 'needsRevision':
      return t.revisionNotChosen;
    case 'blocked':
      return t.blocked[state.reason];
  }
};

export const toIssueLock = (input: IssueLockInput): IssueLock => {
  const t = messages.emergencyWorkOrder.lock;

  if (input.isIssuing) {
    return { reason: t.issuing, isUncertain: false, canRetryRelease: false };
  }

  if (input.pending !== null) {
    const isUnknown = input.pending.failedAt === 'unknown';

    return {
      reason: isUnknown
        ? t.releaseUnknown(input.pending.workOrderNo)
        : t.notSent(input.pending.workOrderNo),
      isUncertain: isUnknown,
      canRetryRelease: true,
    };
  }

  if (input.isCreateUncertain === true) {
    return { reason: t.uncertain, isUncertain: true, canRetryRelease: false };
  }

  if (isUnknownOutcome(input.issueError)) {
    return { reason: t.uncertain, isUncertain: true, canRetryRelease: false };
  }

  if (isForbiddenIssue(input.issueError)) {
    return { reason: t.forbidden, isUncertain: false, canRetryRelease: false };
  }

  if (input.isPlanlessIssueOpen === false) {
    return { reason: t.notOpenYet, isUncertain: false, canRetryRelease: false };
  }

  if (!isEmergencyTypeCodeKnown(input.typeCode)) {
    return { reason: t.typeCodeUnknown, isUncertain: false, canRetryRelease: false };
  }

  const blocked = expansionReason(input.expansion);
  if (blocked !== undefined) {
    return { reason: blocked, isUncertain: false, canRetryRelease: false };
  }

  if (!input.isInputComplete) {
    return { reason: t.inputIncomplete, isUncertain: false, canRetryRelease: false };
  }

  return { reason: undefined, isUncertain: false, canRetryRelease: false };
};
