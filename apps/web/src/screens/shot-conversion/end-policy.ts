import { messages } from '@omf-mes/i18n';

import type { OperationPolicy } from './types';

const t = messages.shotConversion.end;

export interface EndAvailability {
  can: boolean;
  reason: string | null;
}

const AVAILABLE: EndAvailability = { can: true, reason: null };

export const endAvailability = (policy: OperationPolicy): EndAvailability => {
  const to = policy.effectiveTo;

  return to === null || to === undefined || to === ''
    ? AVAILABLE
    : { can: false, reason: t.alreadyEnded };
};

export const validateEndDate = (policy: OperationPolicy, endOn: string): string | null => {
  if (endOn === '') return t.dateRequired;

  return endOn < policy.effectiveFrom ? t.dateBeforeStart(policy.effectiveFrom) : null;
};
