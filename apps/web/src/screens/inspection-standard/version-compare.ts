import { messages } from '@omf-mes/i18n';

import { XRF_DATA_TYPE } from './item-validation';
import type { InspectionItemSpec, VersionFormValues } from './types';

const t = messages.inspectionStandard;

export interface CompareLabels {
  samplingMethod: (code: string) => string;
  inspectionFrequency: (code: string) => string;
  frequencyIntervalUom: (code: string) => string;
  dataType: (code: string) => string;
  uom: (uomId: string) => string;
  inspectionMethod: (code: string) => string;
  equipment: (equipmentId: string) => string;
}

export interface SettingRow {
  key: string;
  label: string;
  base: string;
  target: string;
  changed: boolean;
}

export type ItemCompareStatus = 'added' | 'removed' | 'changed' | 'same';

export interface ItemCompareRow {
  code: string;
  name: string;
  status: ItemCompareStatus;
  baseValue: string;
  targetValue: string;
  changes: string[];
}

const EMPTY = t.values.empty;

const text = (value: string): string => (value === '' ? EMPTY : value);
const labelOrEmpty = (value: string, label: (value: string) => string): string =>
  value === '' ? EMPTY : label(value);

export const compareSettings = (
  base: VersionFormValues,
  target: VersionFormValues,
  labels: CompareLabels,
): SettingRow[] => {
  const fields: {
    key: Exclude<keyof VersionFormValues, 'inspectionMethodText'>;
    label: string;
    format: (value: string) => string;
  }[] = [
    { key: 'effectiveFrom', label: t.fields.effectiveFrom, format: text },
    { key: 'effectiveTo', label: t.fields.effectiveTo, format: text },
    {
      key: 'samplingMethodCode',
      label: t.fields.samplingMethod,
      format: (value) => labelOrEmpty(value, labels.samplingMethod),
    },
    { key: 'samplingRatio', label: t.fields.samplingRatio, format: text },
    { key: 'samplingQty', label: t.fields.samplingQty, format: text },
    { key: 'aqlValue', label: t.fields.aqlValue, format: text },
    {
      key: 'aqlInspectionLevelCode',
      label: t.fields.aqlInspectionLevel,
      format: (value) => labelOrEmpty(value, (code) => t.values.aqlLevels[code] ?? code),
    },
    { key: 'acceptanceNumber', label: t.fields.acceptanceNumber, format: text },
    { key: 'rejectionNumber', label: t.fields.rejectionNumber, format: text },
    { key: 'guideText', label: t.fields.guideText, format: text },
  ];

  return fields.map(({ key, label, format }) => ({
    key,
    label,
    base: format(base[key]),
    target: format(target[key]),
    changed: base[key] !== target[key],
  }));
};

const numberText = (value: number | null | undefined): string =>
  value === null || value === undefined ? EMPTY : String(value);
const idText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);
const flagText = (value: boolean): string => (value ? t.compare.yes : t.compare.no);

const itemFields = (
  spec: InspectionItemSpec,
  labels: CompareLabels,
): { label: string; value: string }[] => [
  { label: t.fields.inspectionItemName, value: spec.inspectionItemName },
  { label: t.fields.dataType, value: labelOrEmpty(spec.dataTypeCode, labels.dataType) },
  { label: t.inline.xrfMaterial, value: spec.xrfMaterialName ?? EMPTY },
  { label: t.fields.uom, value: labelOrEmpty(idText(spec.uomId), labels.uom) },
  { label: t.fields.targetValue, value: numberText(spec.targetValue) },
  { label: t.fields.lowerLimit, value: numberText(spec.lowerLimit) },
  { label: t.fields.upperLimit, value: numberText(spec.upperLimit) },
  { label: t.fields.measurementCount, value: String(spec.measurementCount) },
  {
    label: t.fields.inspectionMethod,
    value: labelOrEmpty(spec.inspectionMethodCode ?? '', labels.inspectionMethod),
  },
  {
    label: t.fields.defaultInspectionEquipment,
    value: labelOrEmpty(idText(spec.defaultInspectionEquipmentId), labels.equipment),
  },
  { label: t.dialog.requiredFlagLabel, value: flagText(spec.requiredFlag) },
  { label: t.dialog.automaticJudgmentLabel, value: flagText(spec.automaticJudgment) },
];

const summaryOf = (spec: InspectionItemSpec | undefined, labels: CompareLabels): string => {
  if (spec === undefined) return EMPTY;
  if (spec.dataTypeCode === XRF_DATA_TYPE) return spec.xrfMaterialName ?? EMPTY;
  if (spec.targetValue !== null && spec.targetValue !== undefined) return String(spec.targetValue);
  if (
    (spec.lowerLimit !== null && spec.lowerLimit !== undefined) ||
    (spec.upperLimit !== null && spec.upperLimit !== undefined)
  ) {
    return `${numberText(spec.lowerLimit)}~${numberText(spec.upperLimit)}`;
  }
  return labelOrEmpty(spec.dataTypeCode, labels.dataType);
};

export const compareItems = (
  base: readonly InspectionItemSpec[],
  target: readonly InspectionItemSpec[],
  labels: CompareLabels,
): ItemCompareRow[] => {
  const baseByCode = new Map(base.map((spec) => [spec.inspectionItemCode, spec]));
  const targetCodes = new Set(target.map((spec) => spec.inspectionItemCode));

  const rows: ItemCompareRow[] = target.map((spec) => {
    const before = baseByCode.get(spec.inspectionItemCode);
    if (before === undefined) {
      return {
        code: spec.inspectionItemCode,
        name: spec.inspectionItemName,
        status: 'added',
        baseValue: EMPTY,
        targetValue: summaryOf(spec, labels),
        changes: [],
      };
    }
    const beforeFields = itemFields(before, labels);
    const changes = itemFields(spec, labels).flatMap((field, index) => {
      const old = beforeFields[index]?.value ?? EMPTY;
      return old === field.value ? [] : [t.compare.change(field.label, old, field.value)];
    });
    return {
      code: spec.inspectionItemCode,
      name: spec.inspectionItemName,
      status: changes.length === 0 ? 'same' : 'changed',
      baseValue: summaryOf(before, labels),
      targetValue: summaryOf(spec, labels),
      changes,
    };
  });

  for (const spec of base) {
    if (!targetCodes.has(spec.inspectionItemCode)) {
      rows.push({
        code: spec.inspectionItemCode,
        name: spec.inspectionItemName,
        status: 'removed',
        baseValue: summaryOf(spec, labels),
        targetValue: EMPTY,
        changes: [],
      });
    }
  }

  return rows;
};
