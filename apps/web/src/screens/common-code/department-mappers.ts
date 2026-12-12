import type { components } from '@omf-mes/api-client';

import type { Department, DepartmentFormValues, DepartmentRow } from './types';

type DepartmentCreate = components['schemas']['DepartmentCreate'];
type DepartmentUpdate = components['schemas']['DepartmentUpdate'];

const foldSelfReference = (
  departmentId: number,
  parentDepartmentId: number | null | undefined,
): number | null =>
  parentDepartmentId === null ||
  parentDepartmentId === undefined ||
  parentDepartmentId === departmentId
    ? null
    : parentDepartmentId;

export const toDepartmentRows = (departments: readonly Department[]): DepartmentRow[] =>
  departments.map((department) => ({
    departmentId: department.departmentId,
    departmentCode: department.departmentCode,
    departmentName: department.departmentName,
    parentDepartmentId: foldSelfReference(department.departmentId, department.parentDepartmentId),
    businessUnitId: department.businessUnitId ?? null,
    isActive: department.isActive,
  }));

const optionalNumberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

export const departmentToFormValues = (department: Department): DepartmentFormValues => ({
  departmentCode: department.departmentCode,
  departmentName: department.departmentName,
  parentDepartmentId: optionalNumberToText(
    foldSelfReference(department.departmentId, department.parentDepartmentId),
  ),
  businessUnitId: optionalNumberToText(department.businessUnitId),
});

export const emptyDepartmentFormValues = (): DepartmentFormValues => ({
  departmentCode: '',
  departmentName: '',
  parentDepartmentId: '',
  businessUnitId: '',
});

const textToOptionalNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

export const toDepartmentUpdate = (values: DepartmentFormValues): DepartmentUpdate => ({
  departmentCode: values.departmentCode.trim(),
  departmentName: values.departmentName.trim(),
  parentDepartmentId: textToOptionalNumber(values.parentDepartmentId),
  businessUnitId: textToOptionalNumber(values.businessUnitId),
});

export const toDepartmentCreate = (values: DepartmentFormValues): DepartmentCreate => ({
  departmentCode: values.departmentCode.trim(),
  departmentName: values.departmentName.trim(),
  ...(values.parentDepartmentId === ''
    ? {}
    : { parentDepartmentId: Number(values.parentDepartmentId) }),
  ...(values.businessUnitId === '' ? {} : { businessUnitId: Number(values.businessUnitId) }),
});

export const isSameDepartmentValues = (a: DepartmentFormValues, b: DepartmentFormValues): boolean =>
  a.departmentCode === b.departmentCode &&
  a.departmentName === b.departmentName &&
  a.parentDepartmentId === b.parentDepartmentId &&
  a.businessUnitId === b.businessUnitId;
