import type { ApiError, ErrorItem, ItemResourceMap } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import {
  resourceMapKeyOf,
  rowResourceMapKey,
  type ItemResourceMapFormValues,
} from './item-resource-map-draft';

const t = messages.itemExtendedAttrs.itemResourceMap.validation;

const isNonNegativeInteger = (value: string): boolean => /^\d+$/.test(value.trim());

export const validateItemResourceMap = (
  values: ItemResourceMapFormValues,
  rows: readonly ItemResourceMap[],
  editingId: number | null,
): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.equipmentId === '' && values.moldId === '') {
    errors.equipmentId = t.equipmentOrMold;
  }

  if (values.priorityNo.trim() === '') {
    errors.priorityNo = t.required;
  } else if (!isNonNegativeInteger(values.priorityNo)) {
    errors.priorityNo = t.priorityNoInvalid;
  }

  for (const field of ['moldChangeMinutes', 'purgeMinutes'] as const) {
    const text = values[field].trim();
    if (text !== '' && (!/^\d+$/.test(text) || Number(text) > 1440))
      errors[field] = t.minutesInvalid;
  }

  if (errors.equipmentId === undefined) {
    const key = resourceMapKeyOf(values);
    const isDuplicate = rows.some(
      (row) => row.itemResourceMapId !== editingId && rowResourceMapKey(row) === key,
    );

    if (isDuplicate) errors.moldId = t.duplicate;
  }

  return errors;
};

export const restateItemResourceMapError = (item: ErrorItem): string | undefined => {
  if (item.field === 'equipmentId' && item.code === 'REQUIRED') return t.equipmentOrMold;
  if (item.code === 'UNIQUE_VIOLATION') return t.duplicate;

  return undefined;
};

export const restateItemResourceMapApiError = (error: ApiError | null): ApiError | null =>
  error?.kind === 'validation'
    ? {
        ...error,
        errors: error.errors.map((item) => ({
          ...item,
          message: restateItemResourceMapError(item) ?? item.message,
        })),
      }
    : error;
