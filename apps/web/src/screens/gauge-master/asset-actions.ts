import { messages } from '@omf-mes/i18n';

import { DISPOSED_STATUS_CODE, type CodeOption } from './code-options';
import type { Equipment } from './types';

const t = messages.gaugeMaster.actionReasons;

export interface ActionAvailability {
  enabled: boolean;
  /** 열려 있으면 `null`. 잠겨 있으면 반드시 문장이 있다 — 감추지 않는다 */
  reason: string | null;
}

const ALLOWED: ActionAvailability = { enabled: true, reason: null };

export type RetireTarget = Pick<Equipment, 'isActive' | 'statusCode'>;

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

export const editAvailability = (target: RetireTarget | null): ActionAvailability => {
  if (target === null) return unknown();

  return target.statusCode === DISPOSED_STATUS_CODE
    ? { enabled: false, reason: t.disposedNoEdit }
    : ALLOWED;
};

export const recordAvailability = (target: RetireTarget | null): ActionAvailability => {
  if (target === null) return unknown();

  return target.statusCode === DISPOSED_STATUS_CODE
    ? { enabled: false, reason: t.alreadyDisposed }
    : ALLOWED;
};
