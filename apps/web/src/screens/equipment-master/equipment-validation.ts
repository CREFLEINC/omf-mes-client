import { messages } from '@omf-mes/i18n';

import type { EquipmentFormValues } from './types';

const t = messages.equipmentMaster.validation;

export const EQUIPMENT_FORM_FIELDS: readonly string[] = [
  'equipmentCode',
  'equipmentName',
  'nameVi',
  'equipmentTypeCode',
  'productionLineId',
  'processId',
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

  return errors;
};
