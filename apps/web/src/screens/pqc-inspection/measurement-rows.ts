import type { components } from '@omf-mes/api-client';

import { XRF_DATA_TYPE } from '../parts-iqc-inspection/xrf';

export type InspectionItemSpecResponse = components['schemas']['InspectionItemSpec'];
export type InspectionMeasurementResponse = components['schemas']['InspectionMeasurement'];

export interface SpecRange {
  target: number | null;
  lower: number | null;
  upper: number | null;
  uomId: number | null;
}

export interface MeasurementRow {
  key: string;
  inspectionItemSpecId: number;
  displayNo: number;
  itemName: string;
  itemCode: string;
  dataTypeCode: string;
  automaticJudgment: boolean;
  sampleNo: number;
  sampleCount: number;
  required: boolean;
  spec: SpecRange;
  measured: MeasuredValue | null;
}

export interface MeasuredValue {
  numericValue: number | null;
  textValue: string | null;
  booleanValue: boolean | null;
  judgmentCode: string;
  measuredAt: string;
  inspectionEquipmentId: number | null;
  calibrationExpired: boolean;
}

const toMeasuredValue = (item: InspectionMeasurementResponse): MeasuredValue => ({
  numericValue: item.numericValue ?? null,
  textValue: item.textValue ?? null,
  booleanValue: item.booleanValue ?? null,
  judgmentCode: item.judgmentCode,
  measuredAt: item.measuredAt,
  inspectionEquipmentId: item.inspectionEquipmentId ?? null,
  calibrationExpired: item.calibrationExpiredAtMeasurement ?? false,
});

const indexOf = (measurements: InspectionMeasurementResponse[]): Map<string, MeasuredValue> => {
  const index = new Map<string, MeasuredValue>();

  for (const item of measurements) {
    index.set(`${item.inspectionItemSpecId}-${item.sampleNo}`, toMeasuredValue(item));
  }

  return index;
};

const bySequence = (left: InspectionItemSpecResponse, right: InspectionItemSpecResponse): number =>
  left.sequenceNo - right.sequenceNo;

export const toMeasurementRows = (
  specs: InspectionItemSpecResponse[],
  measurements: InspectionMeasurementResponse[],
): MeasurementRow[] => {
  const index = indexOf(measurements);

  return [...specs]
    .filter((spec) => spec.dataTypeCode !== XRF_DATA_TYPE)
    .sort(bySequence)
    .flatMap((spec, position) => {
      const sampleCount = spec.measurementCount > 0 ? spec.measurementCount : 1;

      return Array.from({ length: sampleCount }, (_unused, offset) => {
        const sampleNo = offset + 1;

        return {
          key: `${spec.inspectionItemSpecId}-${sampleNo}`,
          inspectionItemSpecId: spec.inspectionItemSpecId,
          displayNo: position + 1,
          itemName: spec.inspectionItemName,
          itemCode: spec.inspectionItemCode,
          dataTypeCode: spec.dataTypeCode,
          automaticJudgment: spec.automaticJudgment ?? true,
          sampleNo,
          sampleCount,
          required: spec.requiredFlag,
          spec: {
            target: spec.targetValue ?? null,
            lower: spec.lowerLimit ?? null,
            upper: spec.upperLimit ?? null,
            uomId: spec.uomId ?? null,
          },
          measured: index.get(`${spec.inspectionItemSpecId}-${sampleNo}`) ?? null,
        };
      });
    });
};

export const isOutOfSpec = (row: MeasurementRow): boolean => {
  const value = row.measured?.numericValue;

  if (value === null || value === undefined) return false;

  const { lower, upper } = row.spec;

  if (lower !== null && value < lower) return true;

  return upper !== null && value > upper;
};
