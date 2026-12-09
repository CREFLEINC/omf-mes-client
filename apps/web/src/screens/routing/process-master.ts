import type { components } from '@omf-mes/api-client';

import type { Process, ProcessFormValues } from './types';

type ProcessCreate = components['schemas']['ProcessCreate'];
type ProcessUpdate = components['schemas']['ProcessUpdate'];

export const emptyProcessFormValues = (): ProcessFormValues => ({
  processCode: '',
  processName: '',
  nameVi: '',
  processTypeCode: '',
});

export const processToFormValues = (process: Process): ProcessFormValues => ({
  processCode: process.processCode,
  processName: process.processName,
  nameVi: process.nameVi ?? '',
  processTypeCode: process.processTypeCode,
});

export const isSameProcessValues = (left: ProcessFormValues, right: ProcessFormValues): boolean =>
  left.processCode === right.processCode &&
  left.processName === right.processName &&
  left.nameVi === right.nameVi &&
  left.processTypeCode === right.processTypeCode;

/** 베트남어 이름은 비우면 null 로 보낸다 — 서버가 빈 값을 지움으로 읽는다. */
const nameViOrNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export const toProcessCreate = (values: ProcessFormValues): ProcessCreate => ({
  processCode: values.processCode.trim(),
  processName: values.processName.trim(),
  nameVi: nameViOrNull(values.nameVi),
  processTypeCode: values.processTypeCode,
});

export const toProcessUpdate = (values: ProcessFormValues): ProcessUpdate => ({
  processCode: values.processCode.trim(),
  processName: values.processName.trim(),
  nameVi: nameViOrNull(values.nameVi),
  processTypeCode: values.processTypeCode,
});
