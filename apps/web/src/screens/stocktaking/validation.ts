import { messages } from '@omf-mes/i18n';

import { isCalendarDate } from './filters';
import type { OpenDraft } from './open-request';

const t = messages.stocktaking;

export const CODE_MAX = 50;

export const OPEN_FIELD_NAMES = {
  countType: 'countTypeCode',
  warehouse: 'warehouseId',
  plannedDate: 'plannedDate',
} as const;

export const OPEN_FORM_FIELDS: readonly string[] = Object.values(OPEN_FIELD_NAMES);

export interface OpenGateInput {
  isCountTypeListPending: boolean;
  draft: OpenDraft;
}

const isBlank = (value: string): boolean => value.trim() === '';

export const openBlockReason = (input: OpenGateInput): string | null => {
  if (input.isCountTypeListPending) return t.actionReasons.openCodeListPending;
  if (isBlank(input.draft.countType)) return t.actionReasons.openNeedsCountType;
  if (input.draft.warehouse === '') return t.actionReasons.openNeedsWarehouse;
  if (input.draft.plannedDate === '') return t.actionReasons.openNeedsPlannedDate;

  return null;
};

export const validateOpenDraft = (draft: OpenDraft): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (draft.countType.trim().length > CODE_MAX) {
    errors[OPEN_FIELD_NAMES.countType] = t.errors.codeTooLong(CODE_MAX);
  }

  if (draft.plannedDate !== '' && !isCalendarDate(draft.plannedDate)) {
    errors[OPEN_FIELD_NAMES.plannedDate] = t.errors.plannedDateInvalid;
  }

  return errors;
};
