import { messages } from '@omf-mes/i18n';

import type { WarehouseFormValues } from './types';

const t = messages.warehouseLocation.validation;

export const WAREHOUSE_FORM_FIELDS: readonly string[] = [
  'businessUnitId',
  'warehouseCode',
  'warehouseName',
  'warehouseTypeCode',
  'isExternal',
  'isDefect',
  'replenishSourceWarehouseId',
];

export const validateWarehouse = (values: WarehouseFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.warehouseCode === '') {
    errors.warehouseCode = t.required;
  } else if (values.warehouseCode.trim() === '') {
    errors.warehouseCode = t.codeBlank;
  }

  if (values.warehouseName.trim() === '') {
    errors.warehouseName = t.required;
  }

  if (values.warehouseTypeCode === '') {
    errors.warehouseTypeCode = t.required;
  }

  if (values.businessUnitId === '') {
    errors.businessUnitId = t.required;
  }

  return errors;
};
