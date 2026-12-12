import { messages } from '@omf-mes/i18n';

import { usesDateAxis } from './code-options';
import type { ToolFormValues } from './types';

const t = messages.toolMaster.validation;

export const TOOL_FORM_FIELDS: readonly string[] = [
  'moldCode',
  'moldName',
  'toolTypeCode',
  'plantId',
  'cavityCount',
  'activeCavityCount',
  'activeCavityReason',
  'guaranteedShotCount',
  'pmTriggerTypeCode',
  'pmCycleInterval',
  'pmCycleUnitCode',
];

const POSITIVE_INTEGER = /^\d+$/;

const isPositiveInteger = (text: string): boolean =>
  POSITIVE_INTEGER.test(text) && Number(text) > 0;

export interface ToolValidationContext {
  isCreate: boolean;
}

export const validateTool = (
  values: ToolFormValues,
  context: ToolValidationContext,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.moldCode === '') {
    errors.moldCode = t.required;
  } else if (values.moldCode.trim() === '') {
    errors.moldCode = t.codeBlank;
  }

  if (values.moldName.trim() === '') {
    errors.moldName = t.required;
  }

  if (values.toolTypeCode === '') {
    errors.toolTypeCode = t.required;
  }

  if (context.isCreate && values.plantId === '') {
    errors.plantId = t.required;
  }

  const cavity = values.cavityCount.trim();

  if (cavity === '') {
    errors.cavityCount = t.required;
  } else if (!isPositiveInteger(cavity)) {
    errors.cavityCount = t.cavityPositiveInteger;
  }

  const active = values.activeCavityCount.trim();

  if (
    active !== '' &&
    (!isPositiveInteger(active) ||
      (errors.cavityCount === undefined && Number(active) > Number(cavity)))
  ) {
    errors.activeCavityCount = t.activeCavityRange;
  }

  const guaranteed = values.guaranteedShotCount.trim();

  if (guaranteed !== '' && !isPositiveInteger(guaranteed)) {
    errors.guaranteedShotCount = t.guaranteedPositiveInteger;
  }

  if (values.pmTriggerTypeCode === '') {
    errors.pmTriggerTypeCode = t.required;
  }

  if (usesDateAxis(values.pmTriggerTypeCode)) {
    if (values.pmCycleUnitCode === '') {
      errors.pmCycleUnitCode = t.cycleRequired;
    }

    const interval = values.pmCycleInterval.trim();

    if (interval === '') {
      errors.pmCycleInterval = t.cycleRequired;
    } else if (!isPositiveInteger(interval)) {
      errors.pmCycleInterval = t.intervalPositiveInteger;
    }
  }

  return errors;
};
