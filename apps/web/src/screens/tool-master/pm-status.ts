import { PM_TRIGGER } from './code-options';
import type { Mold } from './types';

export type PmStatus = 'notRequired' | 'due' | 'beforeDue' | 'unknown';

export type PmJudgment =
  | { status: Extract<PmStatus, 'notRequired' | 'beforeDue' | 'unknown'>; axis: null }
  | { status: Extract<PmStatus, 'due'>; axis: NonNullable<Mold['pmDueAxisCode']> | null };

export type PmTarget = Pick<Mold, 'pmTriggerTypeCode' | 'pmDue' | 'pmDueAxisCode'>;

export const judgePm = (tool: PmTarget): PmJudgment => {
  if (tool.pmDue === true) {
    const axis = tool.pmDueAxisCode;

    return { status: 'due', axis: axis ?? null };
  }

  if (tool.pmTriggerTypeCode === PM_TRIGGER.none) return { status: 'notRequired', axis: null };

  return tool.pmDue === false
    ? { status: 'beforeDue', axis: null }
    : { status: 'unknown', axis: null };
};
