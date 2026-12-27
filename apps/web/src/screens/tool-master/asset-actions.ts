import { messages } from '@omf-mes/i18n';

import { DISPOSED_STATUS_CODE, type CodeOption } from './code-options';
import type { Mold } from './types';

const t = messages.toolMaster.actionReasons;
const r = messages.toolMaster.retire;

export interface ActionAvailability {
  enabled: boolean;
  /** 열려 있으면 `null`. 잠겨 있으면 반드시 문장이 있다 — 감추지 않는다 */
  reason: string | null;
}

const ALLOWED: ActionAvailability = { enabled: true, reason: null };

export type RetireTarget = Pick<Mold, 'isActive' | 'statusCode'>;

const unknown = (): ActionAvailability => ({ enabled: false, reason: t.targetUnknown });

export const deactivateAvailability = (target: RetireTarget | null): ActionAvailability => {
  if (target === null) return unknown();

  return target.isActive ? ALLOWED : { enabled: false, reason: t.alreadyInactive };
};

export const disposeAvailability = (
  target: RetireTarget | null,
  statusOptions: readonly CodeOption[],
): ActionAvailability => {
  if (target === null) return unknown();

  if (!statusOptions.some((option) => option.value === DISPOSED_STATUS_CODE)) {
    return { enabled: false, reason: t.disposeUnavailable };
  }

  return target.statusCode === DISPOSED_STATUS_CODE
    ? { enabled: false, reason: t.alreadyDisposed }
    : ALLOWED;
};

export const referenceNote = (
  referenceCount: number | null | undefined,
  isCapped = false,
): string => {
  if (referenceCount === null || referenceCount === undefined) return r.referenceUnknown;

  return referenceCount === 0 ? r.referenceNone : r.referenceCount(referenceCount, isCapped);
};

export const labelNote = (labelIssueCount: number | null): string | null =>
  labelIssueCount === null || labelIssueCount === 0 ? null : r.labelIssued(labelIssueCount);
