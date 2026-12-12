import { messages } from '@omf-mes/i18n';

import { DESCRIPTION_SHORT_THRESHOLD } from './codes';
import type { NonconformanceCreate, TargetRow } from './types';

export interface NonconformanceFormValue {
  severityCode: string;
  description: string;
  departmentId: string;
}

export const EMPTY_NONCONFORMANCE_FORM: NonconformanceFormValue = {
  severityCode: '',
  description: '',
  departmentId: '',
};

export interface NonconformanceFormErrors {
  severityCode?: string;
  description?: string;
}

export const validateNonconformanceForm = (
  value: NonconformanceFormValue,
): NonconformanceFormErrors => {
  const t = messages.dispositionRequest.check;
  const errors: NonconformanceFormErrors = {};

  if (value.severityCode.trim() === '') errors.severityCode = t.noSeverity;
  if (value.description.trim() === '') errors.description = t.noDescription;

  return errors;
};

export const hasBlockingError = (errors: NonconformanceFormErrors): boolean =>
  errors.severityCode !== undefined || errors.description !== undefined;

export const descriptionWarning = (value: NonconformanceFormValue): string | undefined => {
  const trimmed = value.description.trim();
  return trimmed !== '' && trimmed.length < DESCRIPTION_SHORT_THRESHOLD
    ? messages.dispositionRequest.check.shortDescription
    : undefined;
};

export const hasNonconformanceInput = (value: NonconformanceFormValue): boolean =>
  value.severityCode !== '' || value.description.trim() !== '' || value.departmentId !== '';

export const toNonconformanceCreateBody = (
  value: NonconformanceFormValue,
  row: TargetRow,
): NonconformanceCreate | undefined => {
  if (hasBlockingError(validateNonconformanceForm(value))) return undefined;
  if (row.lotId === null || row.quantity === null) return undefined;

  const departmentId = Number(value.departmentId);

  return {
    itemId: row.itemId,
    severityCode: value.severityCode.trim(),
    description: value.description.trim(),
    ...(value.departmentId !== '' && Number.isSafeInteger(departmentId) && departmentId > 0
      ? { responsibleDepartmentId: departmentId }
      : {}),
    ...(row.sourceCode === 'PRODUCT' && row.inspectionResultId !== null
      ? { inspectionResultId: row.inspectionResultId }
      : {}),
    lots: [{ lotId: row.lotId, affectedQty: row.quantity, uomId: row.uomId }],
  };
};
