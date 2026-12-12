import { messages } from '@omf-mes/i18n';

import type { RatioFormValues } from './types';

const t = messages.shotConversion.validation;

export const RATIO_FORM_FIELDS: readonly string[] = [
  'valueNumeric',
  'effectiveFrom',
  'effectiveTo',
  'itemId',
  'processId',
  'plantId',
  'businessUnitId',
];

export const parseRatio = (text: string): number | null => {
  const trimmed = text.trim();

  if (trimmed === '') return null;

  const parsed = Number(trimmed);

  return Number.isFinite(parsed) ? parsed : null;
};

export const validateRatio = (values: RatioFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};
  const raw = values.ratio.trim();

  if (raw === '') {
    errors.valueNumeric = t.required;
  } else {
    const ratio = parseRatio(raw);

    if (ratio === null) {
      errors.valueNumeric = t.ratioNumber;
    } else if (ratio <= 0) {
      errors.valueNumeric = t.ratioPositive;
    }
  }

  if (values.effectiveFrom === '') {
    errors.effectiveFrom = t.required;
  }

  if (
    values.effectiveFrom !== '' &&
    values.effectiveTo !== '' &&
    values.effectiveTo < values.effectiveFrom
  ) {
    errors.effectiveTo = t.periodOrder;
  }

  return errors;
};

export const ratioWarning = (values: RatioFormValues): string | null => {
  const ratio = parseRatio(values.ratio);

  return ratio !== null && ratio > 1 ? t.ratioOverOne : null;
};
