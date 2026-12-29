import { messages } from '@omf-mes/i18n';

import { hasTonnage } from './code-options';
import type { EquipmentFormValues } from './types';

const t = messages.equipmentMaster.validation;

const TONNAGE = /^[1-9]\d{0,4}$/;

export const EQUIPMENT_FORM_FIELDS: readonly string[] = [
  'equipmentCode',
  'equipmentName',
  'nameVi',
  'equipmentTypeCode',
  'productionLineId',
  'processId',
  'tonnage',
  'modelName',
  'calibrationRequired',
];

export const validateEquipment = (
  values: EquipmentFormValues,
  mode: 'create' | 'edit' = 'edit',
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (mode === 'edit') {
    if (values.equipmentCode === '') {
      errors.equipmentCode = t.required;
    } else if (values.equipmentCode.trim() === '') {
      errors.equipmentCode = t.codeBlank;
    }
  }

  if (values.equipmentName.trim() === '') {
    errors.equipmentName = t.required;
  }

  if (values.equipmentTypeCode === '') {
    errors.equipmentTypeCode = t.required;
  }

  const tonnage = values.tonnage.trim();
  if (hasTonnage(values.equipmentTypeCode) && tonnage !== '' && !TONNAGE.test(tonnage)) {
    errors.tonnage = t.tonnage;
  }

  return errors;
};
