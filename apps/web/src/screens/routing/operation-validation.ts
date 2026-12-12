import { messages } from '@omf-mes/i18n';

import type { OperationDraft } from './types';

const t = messages.routing.validation;

export const OPERATION_FORM_FIELDS: readonly string[] = [
  'processId',
  'operationName',
  'standardCycleTimeSec',
  'standardYieldRate',
];

const isBlank = (value: string): boolean => value === '';

export const validateOperationDraft = (draft: OperationDraft): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (isBlank(draft.processId)) {
    errors.processId = t.required;
  }

  if (isBlank(draft.operationName)) {
    errors.operationName = t.required;
  } else if (draft.operationName.trim() === '') {
    errors.operationName = t.operationNameBlank;
  }

  if (!isBlank(draft.standardCycleTimeSec)) {
    const seconds = Number(draft.standardCycleTimeSec);

    if (!Number.isFinite(seconds) || seconds <= 0) {
      errors.standardCycleTimeSec = t.cycleTimeInvalid;
    }
  }

  if (!isBlank(draft.standardYieldRate)) {
    const rate = Number(draft.standardYieldRate);

    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      errors.standardYieldRate = t.yieldRateInvalid;
    }
  }

  return errors;
};

export const hasIncompleteDraft = (drafts: OperationDraft[]): boolean =>
  drafts.some((draft) => Object.keys(validateOperationDraft(draft)).length > 0);
