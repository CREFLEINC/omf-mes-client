import { messages } from '@omf-mes/i18n';

import type { GroupFormValues } from './types';

const t = messages.equipmentMaster.validation;

export const GROUP_FORM_FIELDS: readonly string[] = [
  'plantId',
  'groupCode',
  'groupName',
  'nameVi',
  'groupTypeCode',
  'parentGroupId',
  'defaultFgLocationId',
  'expectedStopPct',
];

const STOP_PCT = /^\d{1,2}(\.\d{1,2})?$/;

export interface GroupValidationContext {
  mode: 'create' | 'edit';
  cycleBlockedIds: ReadonlySet<number>;
}

export const validateGroup = (
  values: GroupFormValues,
  context: GroupValidationContext,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (context.mode === 'edit') {
    if (values.groupCode === '') {
      errors.groupCode = t.required;
    } else if (values.groupCode.trim() === '') {
      errors.groupCode = t.codeBlank;
    }
  }

  if (values.groupName.trim() === '') {
    errors.groupName = t.required;
  }

  if (values.groupTypeCode === '') {
    errors.groupTypeCode = t.required;
  }

  if (context.mode === 'create' && values.plantId === '') {
    errors.plantId = t.required;
  }

  if (values.parentGroupId !== '' && context.cycleBlockedIds.has(Number(values.parentGroupId))) {
    errors.parentGroupId = t.parentCycle;
  }

  const stopPct = values.expectedStopPct.trim();
  if (stopPct !== '' && !STOP_PCT.test(stopPct)) {
    errors.expectedStopPct = t.stopPct;
  }

  return errors;
};
