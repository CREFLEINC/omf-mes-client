import type { components } from '@omf-mes/api-client';

import type { Process, ProcessFormValues } from './types';
import { registeredNameOf } from '../../patterns/vi-master-names';

type ProcessCreate = components['schemas']['ProcessCreate'];
type ProcessUpdate = components['schemas']['ProcessUpdate'];

export const emptyProcessFormValues = (): ProcessFormValues => ({
  processCode: '',
  processName: '',
  nameVi: '',
  processTypeCode: '',
  materialReadyRequired: false,
});

export const processToFormValues = (process: Process): ProcessFormValues => ({
  processCode: process.processCode,
  processName: registeredNameOf(process, process.processName),
  nameVi: process.nameVi ?? '',
  processTypeCode: process.processTypeCode,
  materialReadyRequired: process.materialReadyRequired ?? false,
});

export const isSameProcessValues = (left: ProcessFormValues, right: ProcessFormValues): boolean =>
  left.processCode === right.processCode &&
  left.processName === right.processName &&
  left.nameVi === right.nameVi &&
  left.processTypeCode === right.processTypeCode &&
  left.materialReadyRequired === right.materialReadyRequired;

const nameViOrNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export const toProcessCreate = (values: ProcessFormValues, plantId: number): ProcessCreate => ({
  plantId,
  processCode: values.processCode.trim(),
  processName: values.processName.trim(),
  nameVi: nameViOrNull(values.nameVi),
  processTypeCode: values.processTypeCode,
  materialReadyRequired: values.materialReadyRequired,
});

export const toProcessUpdate = (values: ProcessFormValues, plantId: number): ProcessUpdate => ({
  plantId,
  processCode: values.processCode.trim(),
  processName: values.processName.trim(),
  nameVi: nameViOrNull(values.nameVi),
  processTypeCode: values.processTypeCode,
  materialReadyRequired: values.materialReadyRequired,
});
