import { messages } from '@omf-mes/i18n';

import type { WorkCalendar } from './types';

const t = messages.workCalendar.retire;

export interface ActionAvailability {
  enabled: boolean;
  /** 열려 있으면 `null`. 잠겨 있으면 반드시 문장이 있다 — 감추지 않는다 */
  reason: string | null;
}

export type RetireTarget = Pick<WorkCalendar, 'isActive'>;

export const deactivateAvailability = (target: RetireTarget | null): ActionAvailability => {
  if (target === null) return { enabled: false, reason: t.targetUnknown };

  return target.isActive
    ? { enabled: true, reason: null }
    : { enabled: false, reason: t.alreadyInactive };
};

export const applicationNote = (applicationCount: number | null): string => {
  if (applicationCount === null) return t.applicationUnknown;

  return applicationCount === 0 ? t.applicationNone : t.applicationCount(applicationCount);
};
