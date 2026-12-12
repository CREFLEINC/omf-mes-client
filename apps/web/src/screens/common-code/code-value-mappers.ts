import type { components } from '@omf-mes/api-client';

import type { CodeValue, CodeValueFormValues } from './code-value-types';

type CodeValueCreate = components['schemas']['CodeValueCreate'];
type CodeValueUpdate = components['schemas']['CodeValueUpdate'];

const DEFAULT_DISPLAY_ORDER = '0';

const dateToNullable = (value: string): string | null => (value === '' ? null : value);

export const codeValueToFormValues = (codeValue: CodeValue): CodeValueFormValues => ({
  code: codeValue.code,
  codeName: codeValue.codeName,
  displayOrder: String(codeValue.displayOrder),
  effectiveFrom: codeValue.effectiveFrom ?? '',
  effectiveTo: codeValue.effectiveTo ?? '',
});

export const emptyCodeValueFormValues = (): CodeValueFormValues => ({
  code: '',
  codeName: '',
  displayOrder: DEFAULT_DISPLAY_ORDER,
  effectiveFrom: '',
  effectiveTo: '',
});

export const toCodeValueUpdate = (values: CodeValueFormValues): CodeValueUpdate => ({
  code: values.code.trim(),
  codeName: values.codeName.trim(),
  displayOrder: Number(values.displayOrder.trim()),
  effectiveFrom: dateToNullable(values.effectiveFrom),
  effectiveTo: dateToNullable(values.effectiveTo),
});

export const toCodeValueCreate = (
  codeGroupId: number,
  values: CodeValueFormValues,
): CodeValueCreate => ({ codeGroupId, ...toCodeValueUpdate(values) });

export const isSameCodeValueValues = (a: CodeValueFormValues, b: CodeValueFormValues): boolean =>
  a.code === b.code &&
  a.codeName === b.codeName &&
  a.displayOrder === b.displayOrder &&
  a.effectiveFrom === b.effectiveFrom &&
  a.effectiveTo === b.effectiveTo;
