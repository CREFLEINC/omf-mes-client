import type { components } from '@omf-mes/api-client';

import type { WorkCalendar } from './types';

type PageMeta = components['schemas']['PageMeta'];
type WorkCalendarDetailResponse = components['schemas']['WorkCalendarDetailResponse'];
type Editability = components['schemas']['Editability'];

export const pageOf = (items: unknown[], total = items.length): PageMeta => ({
  page: 1,
  size: 20,
  total,
});

export const makeCalendar = (
  workCalendarId: number,
  calendarCode: string,
  overrides: Partial<WorkCalendar> = {},
): WorkCalendar => ({
  workCalendarId,
  calendarCode,
  calendarName: `${calendarCode} 캘린더`,
  isActive: true,
  ...overrides,
});

export const calendarDefault = makeCalendar(5001, 'CAL-A');

export const calendarInactive = makeCalendar(5002, 'CAL-B', { isActive: false });

export const calendarItems: WorkCalendar[] = [calendarDefault, calendarInactive];

export const calendarsResponse = (items: WorkCalendar[] = calendarItems) => ({
  items,
  page: pageOf(items),
});

export const editableCode: Editability = { codeEditable: true, reason: 'EDITABLE' };

export const referencedCode: Editability = {
  codeEditable: false,
  reason: 'REFERENCED',
  referenceCount: 3,
};

export const calendarDetail = (
  calendar: WorkCalendar,
  overrides: Partial<WorkCalendarDetailResponse> = {},
): WorkCalendarDetailResponse => ({
  workCalendar: calendar,
  editability: editableCode,
  applicationCount: 0,
  ...overrides,
});

type Plant = components['schemas']['Plant'];
type ProductionLine = components['schemas']['ProductionLine'];
type WorkCalendarApplication = components['schemas']['WorkCalendarApplication'];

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

export const plantsResponse = (items: Plant[] = plantItems) => ({
  items,
  page: pageOf(items),
});

export const lineItems: ProductionLine[] = [
  {
    productionLineId: 21,
    plantId: 11,
    lineCode: 'LN-1',
    lineName: '프레스라인 A',
    lineTypeCode: 'LINE',
    isActive: true,
  },
  {
    productionLineId: 22,
    plantId: 11,
    lineCode: 'LN-2',
    lineName: '조립라인 B',
    lineTypeCode: 'LINE',
    isActive: true,
  },
];

export const linesResponse = (items: ProductionLine[] = lineItems) => ({
  items,
  page: pageOf(items),
});

export const makeApplication = (
  overrides: Partial<WorkCalendarApplication> = {},
): WorkCalendarApplication => ({
  targetTypeCode: 'PLANT',
  targetId: 11,
  targetName: '제1공장',
  workCalendarId: 5001,
  calendarCode: 'CAL-A',
  ...overrides,
});

export const applicationsResponse = (items: WorkCalendarApplication[] = []) => ({
  items,
  page: pageOf(items),
});

type Equipment = components['schemas']['Equipment'];

export const equipmentItems: Equipment[] = [
  {
    equipmentId: 3001,
    plantId: 11,
    equipmentCode: 'EQ-1',
    equipmentName: '프레스 1호기',
    equipmentTypeCode: 'PRESS',
    productionLineId: 21,
    statusCode: 'IN_SERVICE',
    calibrationRequired: false,
    isActive: true,
  },
];

export const equipmentsResponse = (items: Equipment[] = equipmentItems) => ({
  items,
  page: pageOf(items),
});
