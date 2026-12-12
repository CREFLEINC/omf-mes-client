import { messages } from '@omf-mes/i18n';

import { PLACEHOLDER_CAUSE_CODES } from './code-options';
import { DONE_STATUS, RECEIVED_STATUS, type BreakdownDetailView } from './types';

const t = messages.equipmentFailure;

const hasText = (value: string): boolean => value.trim() !== '';

export const startHandlingLockReason = (detail: BreakdownDetailView | null): string | null => {
  if (detail === null) return t.actions.startHandlingLocked;

  return detail.statusCode === RECEIVED_STATUS ? null : t.actions.startHandlingLocked;
};

export const completeLockReason = (
  detail: BreakdownDetailView | null,
  causeCode: string,
  handlingNote: string,
): string | null => {
  if (detail === null) return t.actions.completeLockedDone;
  if (detail.statusCode === DONE_STATUS) return t.actions.completeLockedDone;
  if (PLACEHOLDER_CAUSE_CODES.length === 0) return t.actions.completeLockedNoCauseCodes;
  if (causeCode === '') return t.actions.completeLockedCause;
  if (!hasText(handlingNote)) return t.actions.completeLockedNote;

  return null;
};

export const saveLockReason = (detail: BreakdownDetailView | null): string | null => {
  if (detail === null) return t.actions.saveLockedDone;

  return detail.statusCode === DONE_STATUS ? t.actions.saveLockedDone : null;
};

export const openDowntimeWarning = (detail: BreakdownDetailView | null): string | null => {
  if (detail === null || detail.openLinkedDowntimeCount === 0) return null;

  return t.detail.openDowntimeWarning(detail.openLinkedDowntimeCount);
};
