import { messages } from '@omf-mes/i18n';

import type { GaugeFormValues } from './types';

const t = messages.gaugeMaster.validation;

export const GAUGE_FORM_FIELDS: readonly string[] = [
  'equipmentCode',
  'equipmentName',
  'equipmentTypeCode',
  'plantId',
  'calibrationCycleTypeCode',
  'calibrationCycleInterval',
  'precisionValue',
  'precisionUomId',
];

export const decimalPlaces = (text: string): number => {
  const dot = text.indexOf('.');

  return dot === -1 ? 0 : text.trim().length - dot - 1;
};

const POSITIVE_INTEGER = /^\d+$/;
const DECIMAL_NUMBER = /^\d+(\.\d+)?$/;

export interface GaugeValidationContext {
  isCreate: boolean;
  decimalScale: number | null;
}

export const validateGauge = (
  values: GaugeFormValues,
  context: GaugeValidationContext,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.equipmentCode === '') {
    errors.equipmentCode = t.required;
  } else if (values.equipmentCode.trim() === '') {
    errors.equipmentCode = t.codeBlank;
  }

  if (values.equipmentName.trim() === '') {
    errors.equipmentName = t.required;
  }

  if (values.equipmentTypeCode === '') {
    errors.equipmentTypeCode = t.required;
  }

  if (context.isCreate && values.plantId === '') {
    errors.plantId = t.required;
  }

  if (values.calibrationRequired) {
    if (values.calibrationCycleTypeCode === '') {
      errors.calibrationCycleTypeCode = t.cycleRequired;
    }

    const interval = values.calibrationCycleInterval.trim();

    if (interval === '') {
      errors.calibrationCycleInterval = t.cycleRequired;
    } else if (!POSITIVE_INTEGER.test(interval) || Number(interval) === 0) {
      errors.calibrationCycleInterval = t.intervalPositiveInteger;
    }
  }

  const precision = values.precisionValue.trim();
  const hasPrecision = precision !== '';
  const hasUom = values.precisionUomId !== '';

  if (hasPrecision && !hasUom) {
    errors.precisionUomId = t.precisionUomRequired;
  }

  if (!hasPrecision && hasUom) {
    errors.precisionValue = t.precisionValueRequired;
  }

  if (hasPrecision) {
    if (!DECIMAL_NUMBER.test(precision) || Number(precision) === 0) {
      errors.precisionValue = t.precisionPositive;
    } else if (context.decimalScale !== null && decimalPlaces(precision) > context.decimalScale) {
      errors.precisionValue = t.precisionScale(context.decimalScale);
    }
  }

  return errors;
};

export const hasRequiredValues = (
  values: GaugeFormValues,
  context: Pick<GaugeValidationContext, 'isCreate'>,
): boolean => {
  const filled = (text: string): boolean => text.trim() !== '';

  if (!filled(values.equipmentCode) || !filled(values.equipmentName)) return false;
  if (values.equipmentTypeCode === '') return false;
  if (context.isCreate && values.plantId === '') return false;
  if (
    values.calibrationRequired &&
    (values.calibrationCycleTypeCode === '' || !filled(values.calibrationCycleInterval))
  ) {
    return false;
  }

  return filled(values.precisionValue) === (values.precisionUomId !== '');
};
