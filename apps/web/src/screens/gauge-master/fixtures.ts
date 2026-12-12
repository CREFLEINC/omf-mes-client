import type { components } from '@omf-mes/api-client';

import type { Equipment } from './types';

type PageMeta = components['schemas']['PageMeta'];
type Plant = components['schemas']['Plant'];
type CodeValue = components['schemas']['CodeValue'];

export const TODAY = '2026-03-10';

export const pageOf = (items: unknown[], total = items.length): PageMeta => ({
  page: 1,
  size: 20,
  total,
});

export const plantItems: Plant[] = [
  {
    plantId: 11,
    legalEntityId: 1,
    businessUnitId: 1,
    plantCode: 'PL-1',
    plantName: '제1공장',
    timezoneCode: 'UTC',
    isActive: true,
  },
  {
    plantId: 12,
    legalEntityId: 1,
    businessUnitId: 1,
    plantCode: 'PL-2',
    plantName: '제2공장',
    timezoneCode: 'UTC',
    isActive: true,
  },
];

export const closedPlant: Plant = {
  plantId: 13,
  legalEntityId: 1,
  businessUnitId: 1,
  plantCode: 'PL-3',
  plantName: '제3공장',
  timezoneCode: 'UTC',
  isActive: false,
};

export const plantsResponse = (items: Plant[] = plantItems) => ({
  items,
  page: pageOf(items),
});

export const makeGauge = (
  equipmentId: number,
  equipmentCode: string,
  overrides: Partial<Equipment> = {},
): Equipment => ({
  equipmentId,
  plantId: 11,
  equipmentCode,
  equipmentName: `${equipmentCode} 계측기`,
  equipmentTypeCode: 'PENDING',
  productionLineId: null,
  statusCode: 'IN_SERVICE',
  calibrationRequired: false,
  isActive: true,
  ...overrides,
});

export const gaugeNotRequired = makeGauge(3001, 'GA-01');

export const gaugeNeverCalibrated = makeGauge(3002, 'GA-02', { calibrationRequired: true });

export const gaugeValid = makeGauge(3003, 'GA-03', {
  calibrationRequired: true,
  calibrationCycleTypeCode: 'MONTH',
  calibrationCycleInterval: 3,
  lastCalibrationDate: '2026-01-05',
  calibrationDueDate: '2026-04-05',
});

export const gaugeExpired = makeGauge(3004, 'GA-04', {
  calibrationRequired: true,
  lastCalibrationDate: '2025-02-01',
  calibrationDueDate: '2026-02-01',
});

export const gaugeItems: Equipment[] = [
  gaugeNotRequired,
  gaugeNeverCalibrated,
  gaugeValid,
  gaugeExpired,
];

export const gaugesResponse = (items: Equipment[] = gaugeItems) => ({
  items,
  page: pageOf(items),
});

export const makeCodeValue = (code: string, codeName: string, isActive = true): CodeValue => ({
  codeValueId: code.length,
  codeGroupId: 1,
  code,
  codeName,
  displayOrder: 1,
  isActive,
});

export const historyTypeCodeValues: CodeValue[] = [
  makeCodeValue('CALIBRATION', '교정'),
  makeCodeValue('CHECK', '점검'),
];

export const resultCodeValues: CodeValue[] = [
  makeCodeValue('PASS', '적합'),
  makeCodeValue('ADJUSTED', '조정 후 적합'),
  makeCodeValue('FAIL', '부적합'),
];

export const statusCodeValues: CodeValue[] = [
  makeCodeValue('IN_SERVICE', '사용중'),
  makeCodeValue('DISPOSED', '폐기'),
  makeCodeValue('RETIRED_CODE', '쓰지 않는 상태', false),
];

export const cycleCodeValues: CodeValue[] = [
  makeCodeValue('DAY', '일'),
  makeCodeValue('MONTH', '개월'),
  makeCodeValue('YEAR', '년'),
];

export const typeCodeValues: CodeValue[] = [
  makeCodeValue('CALIPER', '캘리퍼스'),
  makeCodeValue('MICROMETER', '마이크로미터'),
  makeCodeValue('GAUGE', '게이지'),
];

export const codeValuesResponse = (items: CodeValue[] = statusCodeValues) => ({
  items,
  page: pageOf(items),
});

type Uom = components['schemas']['Uom'];

export const uomItems: Uom[] = [
  { uomId: 1001, uomCode: 'MM', uomName: '밀리미터', decimalScale: 2, isActive: true },
  { uomId: 1002, uomCode: 'UM', uomName: '마이크로미터', decimalScale: 0, isActive: true },
  { uomId: 1003, uomCode: 'OLD', uomName: '쓰지 않는 단위', decimalScale: 3, isActive: false },
];

export const uomsResponse = (items: Uom[] = uomItems) => ({
  items,
  page: pageOf(items),
});

type EquipmentDetailResponse = components['schemas']['EquipmentDetailResponse'];
type Editability = components['schemas']['Editability'];

export const editableCode: Editability = { codeEditable: true, reason: 'EDITABLE' };

export const lockedCode: Editability = {
  codeEditable: false,
  reason: 'REFERENCED',
  referenceCount: 3,
};

export const gaugeDetail = (
  gauge: Equipment,
  overrides: Partial<EquipmentDetailResponse> = {},
): EquipmentDetailResponse => ({
  equipment: gauge,
  editability: editableCode,
  hierarchy: {
    plantName: '제1공장',
    groupNames: [],
    equipmentName: gauge.equipmentName,
    groupAssigned: gauge.productionLineId !== null && gauge.productionLineId !== undefined,
  },
  ...overrides,
});

type Calibration = components['schemas']['Calibration'];

export const makeCalibration = (
  calibrationId: number,
  performedOn: string,
  overrides: Partial<Calibration> = {},
): Calibration => ({
  calibrationId,
  equipmentId: 3003,
  historyTypeCode: 'REGULAR',
  performedOn,
  resultCode: 'PASS',
  blocksUse: false,
  ...overrides,
});

export const calibrationItems: Calibration[] = [
  makeCalibration(9001, '2026-01-05', {
    nextDueOn: '2026-04-05',
    agencyName: '한빛교정원',
    certificateNo: 'CERT-1',
  }),
  makeCalibration(9002, '2025-10-05', { nextDueOn: '2026-01-05' }),
];

export const calibrationsResponse = (
  items: Calibration[] = calibrationItems,
  totalCount?: number,
) => (totalCount === undefined ? { items } : { items, totalCount });
