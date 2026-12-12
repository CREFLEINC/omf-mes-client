import type { components } from '@omf-mes/api-client';

type Calibration = components['schemas']['Calibration'];

export interface PageMeta {
  page: number;
  size: number;
  total: number;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface CalibrationView {
  calibrationId: number;
  equipmentId: number;
  equipmentCode: string | null;
  historyTypeCode: string;
  performedOn: string;
  resultCode: string;
  certificateNo: string | null;
  agencyTypeCode: string | null;
  agencyName: string | null;
  nextDueOn: string | null;
  toleranceNote: string | null;
  performedByUserId: number | null;
  remarks: string | null;
}

export interface CalibrationListResult {
  items: CalibrationView[];
  page: PageMeta;
}

const nullable = <T>(value: T | null | undefined): T | null => value ?? null;

export const toCalibrationView = (source: Calibration): CalibrationView => ({
  calibrationId: source.calibrationId,
  equipmentId: source.equipmentId,
  equipmentCode: nullable(source.equipmentCode),
  historyTypeCode: source.historyTypeCode,
  performedOn: source.performedOn,
  resultCode: source.resultCode,
  certificateNo: nullable(source.certificateNo),
  agencyTypeCode: nullable(source.agencyTypeCode),
  agencyName: nullable(source.agencyName),
  nextDueOn: nullable(source.nextDueOn),
  toleranceNote: nullable(source.toleranceNote),
  performedByUserId: nullable(source.performedByUserId),
  remarks: nullable(source.remarks),
});

export const byRecentFirst = (items: readonly CalibrationView[]): CalibrationView[] =>
  [...items].sort((left, right) => {
    if (left.performedOn !== right.performedOn)
      return left.performedOn < right.performedOn ? 1 : -1;

    return right.calibrationId - left.calibrationId;
  });
