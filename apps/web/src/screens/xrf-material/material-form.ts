import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

export type XrfMaterial = components['schemas']['XrfMaterial'];
export type XrfMaterialWrite = components['schemas']['XrfMaterialWrite'];

const t = messages.xrfMaterial.form;

export interface LimitDraft {
  key: string;
  elementCode: string;
  upperLimitPpm: string;
}

export interface XrfMaterialFormValues {
  materialCode: string;
  materialName: string;
  nameVi: string;
  limits: LimitDraft[];
}

export type LimitField = 'elementCode' | 'upperLimitPpm';

export const limitFieldKey = (index: number, field: LimitField): string =>
  `limits[${String(index)}].${field}`;

const MAX_LIMIT_ROWS = 50;

export const XRF_MATERIAL_FIELDS: readonly string[] = [
  'materialCode',
  'materialName',
  'nameVi',
  'limits',
  ...Array.from({ length: MAX_LIMIT_ROWS }, (_, index) => [
    limitFieldKey(index, 'elementCode'),
    limitFieldKey(index, 'upperLimitPpm'),
  ]).flat(),
];

let limitSeq = 0;

export const newLimitDraft = (elementCode = '', upperLimitPpm = ''): LimitDraft => {
  limitSeq += 1;
  return { key: `limit-${String(limitSeq)}`, elementCode, upperLimitPpm };
};

export const emptyFormValues = (): XrfMaterialFormValues => ({
  materialCode: '',
  materialName: '',
  nameVi: '',
  limits: [newLimitDraft()],
});

export const formValuesFrom = (material: XrfMaterial): XrfMaterialFormValues => ({
  materialCode: material.materialCode,
  materialName: material.materialName,
  nameVi: material.nameVi ?? '',
  limits: material.limits.map((limit) =>
    newLimitDraft(limit.elementCode, String(limit.upperLimitPpm)),
  ),
});

const PPM_PATTERN = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

export const validateXrfMaterial = (values: XrfMaterialFormValues): Record<string, string> => {
  const errors: Record<string, string> = {};

  if (values.materialCode.trim() === '') errors.materialCode = t.required;
  if (values.materialName.trim() === '') errors.materialName = t.required;
  if (values.limits.length === 0) errors.limits = t.limitsEmpty;

  const seen = new Set<string>();
  values.limits.forEach((row, index) => {
    if (row.elementCode === '') {
      errors[limitFieldKey(index, 'elementCode')] = t.required;
    } else if (seen.has(row.elementCode)) {
      errors[limitFieldKey(index, 'elementCode')] = t.duplicateElement;
    } else {
      seen.add(row.elementCode);
    }

    const ppm = row.upperLimitPpm.trim();
    if (ppm === '') {
      errors[limitFieldKey(index, 'upperLimitPpm')] = t.required;
    } else if (!PPM_PATTERN.test(ppm)) {
      errors[limitFieldKey(index, 'upperLimitPpm')] = t.ppmInvalid;
    }
  });

  return errors;
};

export const toXrfMaterialWrite = (values: XrfMaterialFormValues): XrfMaterialWrite => {
  const nameVi = values.nameVi.trim();

  return {
    materialCode: values.materialCode.trim(),
    materialName: values.materialName.trim(),
    nameVi: nameVi === '' ? null : nameVi,
    limits: values.limits.map((row) => ({
      elementCode: row.elementCode,
      upperLimitPpm: Number(row.upperLimitPpm.trim()),
    })),
  };
};

export const withoutLimitErrors = (errors: Record<string, string>): Record<string, string> =>
  Object.fromEntries(Object.entries(errors).filter(([key]) => !key.startsWith('limits')));
