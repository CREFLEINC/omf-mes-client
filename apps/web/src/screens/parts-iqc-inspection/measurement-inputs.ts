import type { components, XrfMeasurementForward } from '@omf-mes/api-client';

import { defectsFromMeasured, denseRow, numberOf, type PartsIqcForm } from './form-state';
import { judgeDimension, kindOf, type ItemJudgment, type JudgmentInput } from './judgment';
import { isManualDimension } from './measurement-table';
import { xrfPartInputOf } from './xrf';

type ItemSpec = components['schemas']['InspectionItemSpec'];
type MeasurementInput = components['schemas']['InspectionMeasurementInput'];

export interface MeasuredRow {
  inspectionItemSpecId: number;
  sampleNo: number;
  numericValue?: number | null;
  booleanValue?: boolean | null;
  textValue?: string | null;
  judgmentCode?: string | null;
  measuredAt?: string | null;
  xrf?: XrfMeasurementForward | null;
}

export interface FormItems {
  dimensions: readonly ItemSpec[];
  checkItems: readonly ItemSpec[];
}

export interface RestoreOptions {
  aqlDefects: boolean;
  keepRejected: boolean;
}

export const restoreMeasured = (
  form: PartsIqcForm,
  specs: readonly ItemSpec[],
  measured: readonly MeasuredRow[],
  { aqlDefects, keepRejected }: RestoreOptions,
): PartsIqcForm => {
  const settle = (id: number, judgment: ItemJudgment): void => {
    if (judgment === null || (keepRejected && form.checks[id] === 'REJECTED')) return;
    form.checks[id] = judgment;
  };
  for (const m of measured) {
    const spec = specs.find((each) => each.inspectionItemSpecId === m.inspectionItemSpecId);
    if (spec === undefined) continue;
    const id = spec.inspectionItemSpecId;
    if (kindOf(spec) === 'xrf') {
      if (m.xrf !== null && m.xrf !== undefined) {
        form.xrf = { ...form.xrf, [id]: xrfPartInputOf(m.xrf, m.measuredAt) };
      }
      continue;
    }
    const picked: ItemJudgment =
      m.judgmentCode === 'ACCEPTED' || m.judgmentCode === 'REJECTED' ? m.judgmentCode : null;
    if (kindOf(spec) === 'dimension') {
      if (m.numericValue == null) continue;
      const row = denseRow(form.values[id], m.sampleNo);
      row[m.sampleNo - 1] = String(m.numericValue);
      form.values[id] = row;
      if (isManualDimension(spec)) settle(id, picked);
      continue;
    }
    if (m.textValue != null && (!keepRejected || (form.texts[id] ?? '') === ''))
      form.texts[id] = m.textValue;
    settle(id, m.booleanValue != null ? (m.booleanValue ? 'ACCEPTED' : 'REJECTED') : picked);
    const defects = aqlDefects ? defectsFromMeasured(measured, id) : undefined;
    if (defects !== undefined) form.defects[id] = defects;
  }
  return form;
};

export const judgmentInputOf = (
  form: PartsIqcForm,
  { dimensions, checkItems }: FormItems,
  versionAcceptance: number | null,
  rest: Pick<JudgmentInput, 'inspectedQty' | 'checkDefects' | 'aqlAcceptance'>,
): JudgmentInput => ({
  inspectedQty: rest.inspectedQty,
  dimensions: dimensions.map((item) => {
    if (isManualDimension(item)) {
      const picked = form.checks[item.inspectionItemSpecId] ?? null;
      return { judgment: picked, outCount: picked === 'REJECTED' ? 1 : 0 };
    }
    return judgeDimension(
      Array.from({ length: item.measurementCount }, (_, i) =>
        numberOf(form.values[item.inspectionItemSpecId]?.[i]),
      ),
      item,
      versionAcceptance,
    );
  }),
  checks: checkItems.map((item): ItemJudgment => form.checks[item.inspectionItemSpecId] ?? null),
  checkDefects: rest.checkDefects,
  requiredDimensions: dimensions.map((item) => item.requiredFlag),
  requiredChecks: checkItems.map((item) => item.requiredFlag),
  aqlAcceptance: rest.aqlAcceptance,
});

export const measurementsOf = (
  form: PartsIqcForm,
  { dimensions, checkItems }: FormItems,
  measuredAt: string,
  checkRows: (item: ItemSpec, judgment: 'ACCEPTED' | 'REJECTED') => number = () => 1,
): MeasurementInput[] => {
  const out: MeasurementInput[] = [];
  dimensions.forEach((item) => {
    const picked = isManualDimension(item)
      ? (form.checks[item.inspectionItemSpecId] ?? null)
      : null;
    for (let i = 0; i < item.measurementCount; i += 1) {
      const value = numberOf(form.values[item.inspectionItemSpecId]?.[i]);
      if (value === null) continue;
      const lower = item.lowerLimit ?? -Infinity;
      const upper = item.upperLimit ?? Infinity;
      out.push({
        inspectionItemSpecId: item.inspectionItemSpecId,
        sampleNo: i + 1,
        numericValue: value,
        judgmentCode: picked ?? (value < lower || value > upper ? 'REJECTED' : 'ACCEPTED'),
        measuredAt,
      });
    }
  });
  checkItems.forEach((item) => {
    const judgment = form.checks[item.inspectionItemSpecId];
    if (judgment == null) return;
    const rows = checkRows(item, judgment);
    for (let sampleNo = 1; sampleNo <= rows; sampleNo += 1) {
      if (item.dataTypeCode !== 'TEXT') {
        out.push({
          inspectionItemSpecId: item.inspectionItemSpecId,
          sampleNo,
          booleanValue: judgment === 'ACCEPTED',
          judgmentCode: judgment,
          measuredAt,
        });
        continue;
      }
      const text = sampleNo === 1 ? (form.texts[item.inspectionItemSpecId] ?? '').trim() : '';
      out.push({
        inspectionItemSpecId: item.inspectionItemSpecId,
        sampleNo,
        ...(text === '' ? {} : { textValue: text }),
        judgmentCode: judgment,
        measuredAt,
      });
    }
  });
  return out;
};
