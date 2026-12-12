import type { components } from '@omf-mes/api-client';

export type InspectionItemSpecResponse = components['schemas']['InspectionItemSpec'];
export type InspectionMeasurementResponse = components['schemas']['InspectionMeasurement'];

export interface SpecRange {
  target: number | null;
  lower: number | null;
  upper: number | null;
}

export interface MeasurementRow {
  key: string;
  inspectionItemSpecId: number;
  displayNo: number;
  itemName: string;
  itemCode: string;
  sampleNo: number;
  sampleCount: number;
  required: boolean;
  dataType: string;
  autoJudgment: boolean;
  spec: SpecRange;
  unit: string | null;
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
  unitOf: (uomId: number | undefined) => string | null = () => null,
): MeasurementRow[] => {
  const index = indexOf(measurements);

  return [...specs].sort(bySequence).flatMap((spec, position) => {
    const sampleCount = spec.measurementCount > 0 ? spec.measurementCount : 1;

    return Array.from({ length: sampleCount }, (_unused, offset) => {
      const sampleNo = offset + 1;

      return {
        key: `${spec.inspectionItemSpecId}-${sampleNo}`,
        inspectionItemSpecId: spec.inspectionItemSpecId,
        displayNo: position + 1,
        itemName: spec.inspectionItemName,
        itemCode: spec.inspectionItemCode,
        sampleNo,
        sampleCount,
        required: spec.requiredFlag,
        dataType: spec.dataTypeCode,
        autoJudgment: spec.automaticJudgment,
        unit: unitOf(spec.uomId ?? undefined),
        spec: {
          target: spec.targetValue ?? null,
          lower: spec.lowerLimit ?? null,
          upper: spec.upperLimit ?? null,
        },
        measured: index.get(`${spec.inspectionItemSpecId}-${sampleNo}`) ?? null,
      };
    });
  });
};

export const hasCalibrationWarning = (rows: MeasurementRow[]): boolean =>
  rows.some((row) => row.measured?.calibrationExpired === true);
