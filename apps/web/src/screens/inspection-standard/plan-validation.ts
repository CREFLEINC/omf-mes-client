import { messages } from '@omf-mes/i18n';

import type { PlanFormValues } from './types';

const t = messages.inspectionStandard.validation;

export const PLAN_FORM_FIELDS: readonly string[] = [
  'inspectionPlanCode',
  'inspectionPlanName',
  'inspectionTypeCode',
  'itemId',
  'routingId',
];

export const validatePlanForm = (
  values: PlanFormValues,
  codeOptional = false,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (codeOptional) {
  } else if (values.inspectionPlanCode === '') {
    errors.inspectionPlanCode = t.required;
  } else if (values.inspectionPlanCode.trim() === '') {
    errors.inspectionPlanCode = t.planCodeBlank;
  }

  if (values.inspectionPlanName === '') {
    errors.inspectionPlanName = t.required;
  } else if (values.inspectionPlanName.trim() === '') {
    errors.inspectionPlanName = t.planNameBlank;
  }

  if (values.inspectionTypeCode === '') {
    errors.inspectionTypeCode = t.required;
  }

  if (values.itemId === '') {
    errors.itemId = t.required;
  }

  return errors;
};
