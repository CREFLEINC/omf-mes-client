import type { components } from '@omf-mes/api-client';

import type { Mold } from './types';

type PageMeta = components['schemas']['PageMeta'];
type Plant = components['schemas']['Plant'];
type CodeValue = components['schemas']['CodeValue'];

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

export const makeTool = (
  moldId: number,
  moldCode: string,
  overrides: Partial<Mold> = {},
): Mold => ({
  moldId,
  plantId: 11,
  moldCode,
  moldName: `${moldCode} 툴`,
  toolTypeCode: 'MOLD',
  cavityCount: 1,
  activeCavityCount: 1,
  activeCavityReason: null,
  currentShotCount: 0,
  statusCode: 'IN_SERVICE',
  isActive: true,
  pmTriggerTypeCode: 'NONE',
  ...overrides,
});

export const toolNotRequired = makeTool(7001, 'TL-01', {
  guaranteedShotCount: 500_000,
  currentShotCount: 128_400,
  availableShotCount: 371_600,
  shotUsageRatio: 25.68,
});

export const toolDueByShot = makeTool(7002, 'TL-02', {
  pmTriggerTypeCode: 'BOTH',
  pmDue: true,
  pmDueAxisCode: 'SHOT',
  guaranteedShotCount: 100_000,
  currentShotCount: 102_500,
  availableShotCount: -2_500,
  shotUsageRatio: 102.5,
});

export const toolDueByDate = makeTool(7003, 'TL-03', {
  pmTriggerTypeCode: 'DATE',
  pmDue: true,
  pmDueAxisCode: 'DATE',
  pmCycleInterval: 6,
  pmCycleUnitCode: 'MONTH',
  lastPmDate: '2026-01-02',
  nextPmDate: '2026-07-02',
  guaranteedShotCount: 300_000,
  currentShotCount: 12_000,
  availableShotCount: 288_000,
  shotUsageRatio: 4,
});

export const toolWithoutGuaranteed = makeTool(7004, 'TL-04', {
  pmTriggerTypeCode: 'SHOT',
  pmDue: false,
  currentShotCount: 5_000,
});

export const toolUnknown = makeTool(7005, 'TL-05', {
  pmTriggerTypeCode: 'DATE',
  guaranteedShotCount: 200_000,
  currentShotCount: 1_000,
});

export const toolDisposed = makeTool(7006, 'TL-06', {
  statusCode: 'DISPOSED',
  isActive: false,
  guaranteedShotCount: 50_000,
  currentShotCount: 50_000,
  availableShotCount: 0,
  shotUsageRatio: 100,
});

export const toolItems: Mold[] = [
  toolNotRequired,
  toolDueByShot,
  toolDueByDate,
  toolWithoutGuaranteed,
  toolUnknown,
  toolDisposed,
];

export const toolsResponse = (items: Mold[] = toolItems) => ({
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

export const statusCodeValues: CodeValue[] = [
  makeCodeValue('IN_SERVICE', '사용중'),
  makeCodeValue('DISPOSED', '폐기'),
  makeCodeValue('RETIRED_CODE', '쓰지 않는 상태', false),
];

export const toolTypeCodeValues: CodeValue[] = [
  makeCodeValue('MOLD', '금형'),
  makeCodeValue('JIG', '지그'),
  makeCodeValue('OTHER', '그 밖의 도구'),
  makeCodeValue('RETIRED_TYPE', '쓰지 않는 유형', false),
];

export const codeValuesOfGroup = (codeGroupCode: string | null): CodeValue[] =>
  codeGroupCode === 'TOOL_TYPE' ? toolTypeCodeValues : statusCodeValues;

export const codeValuesResponse = (items: CodeValue[] = statusCodeValues) => ({
  items,
  page: pageOf(items),
});

type MoldDetailResponse = components['schemas']['MoldDetailResponse'];
type Editability = components['schemas']['Editability'];

export const editableCode: Editability = { codeEditable: true, reason: 'EDITABLE' };

export const referencedCode: Editability = {
  codeEditable: false,
  reason: 'REFERENCED',
  referenceCount: 3,
};

export const labelIssuedCode: Editability = {
  codeEditable: false,
  reason: 'LABEL_ISSUED',
  referenceCount: 0,
};

export const toolDetail = (
  tool: Mold,
  overrides: Partial<MoldDetailResponse> = {},
): MoldDetailResponse => ({
  mold: tool,
  editability: editableCode,
  labelIssueCount: 0,
  ...overrides,
});
