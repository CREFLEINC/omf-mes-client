import type { CodeFormValues, DefectCode, HierarchyCode, ServerFieldNames } from './types';

const foldSelfReference = (id: number, parentId: number | null | undefined): number | null =>
  parentId === null || parentId === undefined || parentId === id ? null : parentId;

export const defectToHierarchyCode = (raw: DefectCode): HierarchyCode => ({
  id: raw.defectCodeId,
  code: raw.defectCode,
  name: raw.defectName,
  parentId: foldSelfReference(raw.defectCodeId, raw.parentDefectCodeId),
  isActive: raw.isActive,
  nameKo: raw.nameKo ?? null,
  nameVi: raw.nameVi ?? null,
  processId: raw.processId ?? null,
});

export const codeToFormValues = (code: HierarchyCode): CodeFormValues => ({
  code: code.code,
  name: code.name,
  nameKo: code.nameKo ?? '',
  nameVi: code.nameVi ?? '',
  parentId: code.parentId === null ? '' : String(code.parentId),
});

export const emptyCodeFormValues = (parentId = ''): CodeFormValues => ({
  code: '',
  name: '',
  nameKo: '',
  nameVi: '',
  parentId,
});

export const isSameCodeValues = (a: CodeFormValues, b: CodeFormValues): boolean =>
  a.code === b.code &&
  a.name === b.name &&
  a.nameKo === b.nameKo &&
  a.nameVi === b.nameVi &&
  a.parentId === b.parentId;

export interface CodeWritePayload {
  code: string;
  name: string;
  nameKo: string | null;
  nameVi: string | null;
  parentId: number | null;
  processId: number | null;
}

export const toWritePayload = (
  values: CodeFormValues,
  preservedProcessId: number | null,
): CodeWritePayload => ({
  code: values.code.trim(),
  name: values.name.trim(),
  nameKo: values.nameKo.trim() === '' ? null : values.nameKo.trim(),
  nameVi: values.nameVi.trim() === '' ? null : values.nameVi.trim(),
  parentId: values.parentId === '' ? null : Number(values.parentId),
  processId: preservedProcessId,
});

export const toFormFieldErrors = (
  serverErrors: Record<string, string>,
  serverFields: ServerFieldNames,
): Partial<Record<keyof CodeFormValues, string>> => {
  const errors: Partial<Record<keyof CodeFormValues, string>> = {};

  for (const [field, message] of Object.entries(serverErrors)) {
    if (field === serverFields.code) errors.code = message;
    else if (field === serverFields.name) errors.name = message;
    else if (field === serverFields.parentId) errors.parentId = message;
  }

  return errors;
};

export const toServerFieldName = (
  field: keyof CodeFormValues,
  serverFields: ServerFieldNames,
): string => {
  switch (field) {
    case 'code':
      return serverFields.code;
    case 'name':
      return serverFields.name;
    case 'parentId':
      return serverFields.parentId;
    case 'nameKo':
    case 'nameVi':
      return field;
  }
};
