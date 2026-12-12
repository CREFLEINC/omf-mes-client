import { messages } from '@omf-mes/i18n';

import { AQL_SAMPLING, FULL_INSPECTION } from './code-options';
import type { VersionFormValues } from './types';

const t = messages.inspectionStandard.validation;

export const VERSION_FORM_FIELDS = [
  'samplingMethodCode',
  'samplingRatio',
  'samplingQty',
  'aqlValue',
  'aqlInspectionLevelCode',
  'acceptanceNumber',
  'guideText',
  'inspectionMethodText',
] as const satisfies readonly (keyof VersionFormValues)[];

const isBlank = (value: string): boolean => value === '';

export const validateVersionForm = (values: VersionFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (isBlank(values.samplingMethodCode)) errors.samplingMethodCode = t.required;

  if (!isBlank(values.acceptanceNumber)) {
    const acceptance = Number(values.acceptanceNumber);

    if (!Number.isFinite(acceptance) || acceptance < 0) {
      errors.acceptanceNumber = t.acceptanceNumberInvalid;
    }
  }

  if (values.samplingMethodCode === AQL_SAMPLING) {
    if (isBlank(values.aqlValue)) errors.aqlValue = t.required;
    if (isBlank(values.aqlInspectionLevelCode)) errors.aqlInspectionLevelCode = t.required;
    return errors;
  }

  const isSampling =
    !isBlank(values.samplingMethodCode) && values.samplingMethodCode !== FULL_INSPECTION;
  if (isSampling && isBlank(values.samplingRatio) && isBlank(values.samplingQty)) {
    errors.samplingRatio = t.samplingRatioRequired;
  }
  if (!isBlank(values.samplingRatio) && !isBlank(values.samplingQty)) {
    errors.samplingQty = t.samplingQtyBoth;
  }
  if (!isBlank(values.samplingQty)) {
    const qty = Number(values.samplingQty);

    if (!Number.isInteger(qty) || qty < 1) errors.samplingQty = t.samplingQtyInvalid;
  }

  if (!isBlank(values.samplingRatio)) {
    const ratio = Number(values.samplingRatio);

    if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) {
      errors.samplingRatio = t.samplingRatioInvalid;
    }
  }

  return errors;
};
