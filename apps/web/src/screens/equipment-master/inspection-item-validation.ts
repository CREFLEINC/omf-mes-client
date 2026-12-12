import { messages } from '@omf-mes/i18n';

import type { InspectionItemFormValues } from './types';

const t = messages.equipmentMaster.inspectionItem;

export const MEASUREMENT_METHOD_CODE = 'MEASUREMENT';

export const INSPECTION_ITEM_FIELDS = [
  'plantId',
  'itemCode',
  'itemName',
  'inspectionTypeCode',
  'judgmentMethodCode',
  'uomId',
  'lowerLimit',
  'upperLimit',
  'sequenceNo',
  'inspectionPoint',
] as const;

export const isMeasurement = (values: InspectionItemFormValues): boolean =>
  values.judgmentMethodCode === MEASUREMENT_METHOD_CODE;

const parseNumber = (value: string): number | null => {
  if (value.trim() === '') return null;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : null;
};

export const validateInspectionItem = (
  values: InspectionItemFormValues,
  options: { isCreate: boolean },
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (options.isCreate && values.plantId === '') errors.plantId = t.validation.required;
  if (options.isCreate && values.itemCode.trim() === '') errors.itemCode = t.validation.required;
  if (values.itemName.trim() === '') errors.itemName = t.validation.required;
  if (values.inspectionTypeCode === '') errors.inspectionTypeCode = t.validation.required;
  if (values.judgmentMethodCode === '') errors.judgmentMethodCode = t.validation.required;

  const sequenceNo = parseNumber(values.sequenceNo);

  if (values.sequenceNo.trim() === '') {
    errors.sequenceNo = t.validation.required;
  } else if (sequenceNo === null || !Number.isSafeInteger(sequenceNo) || sequenceNo < 1) {
    errors.sequenceNo = t.validation.sequencePositive;
  }

  if (!isMeasurement(values)) return errors;

  if (values.uomId === '') errors.uomId = t.validation.required;

  const lower = parseNumber(values.lowerLimit);
  const upper = parseNumber(values.upperLimit);

  if (values.lowerLimit.trim() === '') {
    errors.lowerLimit = t.validation.required;
  } else if (lower === null) {
    errors.lowerLimit = t.validation.mustBeNumber;
  }

  if (values.upperLimit.trim() === '') {
    errors.upperLimit = t.validation.required;
  } else if (upper === null) {
    errors.upperLimit = t.validation.mustBeNumber;
  }

  if (lower !== null && upper !== null && lower > upper) {
    errors.upperLimit = t.validation.limitOrder;
  }

  return errors;
};
