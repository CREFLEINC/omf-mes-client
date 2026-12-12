import type {
  InspectionPlanVersionCreateForward,
  InspectionPlanVersionUpdateForward,
} from '@omf-mes/api-client';

import { AQL_SAMPLING, FULL_INSPECTION } from './code-options';
import type { InspectionPlanVersion, VersionFormValues } from './types';

type InspectionPlanVersionCreate = InspectionPlanVersionCreateForward;
type InspectionPlanVersionUpdate = InspectionPlanVersionUpdateForward;

const optionalNumberToText = (value: number | null | undefined): string =>
  value === null || value === undefined ? '' : String(value);

const optionalTextToNumber = (value: string): number | null =>
  value === '' ? null : Number(value);

const optionalText = (value: string): string | null => (value === '' ? null : value);

type AqlInspectionLevelCode = InspectionPlanVersionCreate['aqlInspectionLevelCode'];

export const versionToFormValues = (version: InspectionPlanVersion): VersionFormValues => ({
  effectiveFrom: version.effectiveFrom,
  effectiveTo: version.effectiveTo ?? '',
  samplingMethodCode: version.samplingMethodCode,
  samplingRatio: optionalNumberToText(version.samplingRatio),
  samplingQty: optionalNumberToText(version.samplingQty),
  aqlValue: optionalNumberToText(version.aqlValue),
  aqlInspectionLevelCode: version.aqlInspectionLevelCode ?? '',
  acceptanceNumber: optionalNumberToText(version.acceptanceNumber),
  rejectionNumber: optionalNumberToText(version.rejectionNumber),
  guideText: version.guideText ?? '',
  inspectionMethodText:
    version.inspectionMethodText === undefined ? null : (version.inspectionMethodText ?? ''),
});

export const emptyVersionFormValues = (): VersionFormValues => ({
  effectiveFrom: '',
  effectiveTo: '',
  samplingMethodCode: FULL_INSPECTION,
  samplingRatio: '',
  samplingQty: '',
  aqlValue: '',
  aqlInspectionLevelCode: '',
  acceptanceNumber: '0',
  rejectionNumber: '',
  guideText: '',
  inspectionMethodText: null,
});

export const toVersionUpdate = (values: VersionFormValues): InspectionPlanVersionUpdate => ({
  samplingMethodCode: values.samplingMethodCode,
  samplingRatio:
    values.samplingMethodCode === FULL_INSPECTION
      ? null
      : optionalTextToNumber(values.samplingRatio),
  samplingQty:
    values.samplingMethodCode === FULL_INSPECTION ? null : optionalTextToNumber(values.samplingQty),
  aqlValue: optionalTextToNumber(values.aqlValue),
  aqlInspectionLevelCode: optionalText(values.aqlInspectionLevelCode) as AqlInspectionLevelCode,
  acceptanceNumber:
    values.samplingMethodCode === AQL_SAMPLING
      ? null
      : optionalTextToNumber(values.acceptanceNumber),
  rejectionNumber: (() => {
    if (values.samplingMethodCode === AQL_SAMPLING) return null;
    const acceptance = optionalTextToNumber(values.acceptanceNumber);
    return acceptance === null ? null : acceptance + 1;
  })(),
  guideText: optionalText(values.guideText.trim()),
  ...(values.inspectionMethodText === null
    ? {}
    : { inspectionMethodText: optionalText(values.inspectionMethodText.trim()) }),
});

export const toVersionCreate = (
  values: VersionFormValues,
  inspectionPlanId: number,
): InspectionPlanVersionCreate => ({
  ...toVersionUpdate(values),
  inspectionPlanId,
});

export const isSameVersionValues = (a: VersionFormValues, b: VersionFormValues): boolean =>
  (Object.keys(a) as (keyof VersionFormValues)[]).every((key) => a[key] === b[key]);
