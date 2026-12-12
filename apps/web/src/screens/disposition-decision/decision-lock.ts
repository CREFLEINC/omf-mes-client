import { isForbidden, type ApiError } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { dispositionLockReason } from './disposition-codes';

export interface DecisionLockInput {
  selectedId: number | null;
  isSaving: boolean;
  writeError: ApiError | null;
  detailError: ApiError | null;
  uomId: number | undefined;
  dispositionTypeCodes: readonly string[];
  otherPendingWriteNo?: string;
}

export interface DecisionLock {
  reason: string | undefined;
  isUncertain: boolean;
}

const HTTP_SERVER_ERROR = 500;

const isUnknownOutcome = (error: ApiError | null): boolean =>
  error !== null &&
  (error.kind === 'network' || (error.kind === 'http' && error.status >= HTTP_SERVER_ERROR));

const isForbiddenWrite = (error: ApiError | null): boolean => error !== null && isForbidden(error);

export const toDecisionLock = (input: DecisionLockInput): DecisionLock => {
  const t = messages.dispositionDecision.form;

  if (input.selectedId === null) return { reason: t.selectFirstReason, isUncertain: false };
  if (input.isSaving) return { reason: t.savingReason, isUncertain: false };
  if (isUnknownOutcome(input.writeError)) {
    return {
      reason:
        input.otherPendingWriteNo === undefined
          ? t.uncertainReason
          : t.uncertainOtherTarget(input.otherPendingWriteNo),
      isUncertain: true,
    };
  }

  if (isForbiddenWrite(input.writeError) || isForbiddenWrite(input.detailError)) {
    return { reason: t.forbiddenReason, isUncertain: false };
  }

  if (input.uomId === undefined) return { reason: t.unitUnknownReason, isUncertain: false };

  return { reason: dispositionLockReason(input.dispositionTypeCodes), isUncertain: false };
};
