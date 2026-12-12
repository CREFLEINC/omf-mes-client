import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type {
  Location,
  LocationFormValues,
  LookupOptions,
  Warehouse,
  WarehouseFormValues,
} from './types';

export const warehouseFixtures: Warehouse[] = [
  {
    warehouseId: 1001,
    plantId: 11,
    businessUnitId: 21,
    warehouseCode: 'WH-01',
    warehouseName: '1공장 자재창고',
    locationPrefix: 'K7PM',
    warehouseTypeCode: 'MATERIAL',
    isExternal: false,
    isDefect: false,
    isActive: true,
    replenishSourceWarehouseId: null,
  },
  {
    warehouseId: 1002,
    plantId: 11,
    businessUnitId: 21,
    warehouseCode: 'WH-02',
    warehouseName: '1공장 제품창고',
    locationPrefix: 'M3QX',
    warehouseTypeCode: 'PRODUCT',
    isExternal: false,
    isDefect: false,
    isActive: true,
    replenishSourceWarehouseId: null,
  },
  {
    warehouseId: 1003,
    plantId: 12,
    businessUnitId: 22,
    warehouseCode: 'WH-03',
    warehouseName: '외부 보관창고',
    locationPrefix: 'R8TW',
    warehouseTypeCode: 'GENERAL',
    isExternal: false,
    isDefect: false,
    isActive: false,
    replenishSourceWarehouseId: null,
  },
];

export const locationFixtures: Location[] = [
  {
    locationId: 2001,
    warehouseId: 1001,
    parentLocationId: null,
    locationCode: 'A-01',
    locationName: 'A구역',
    isActive: true,
    aliasName: null,
    locationLevelCode: null,
    isLeaf: false,
    systemRoleCode: null,
    hasItemRestriction: false,
    itemRestricted: false,
  },
  {
    locationId: 2002,
    warehouseId: 1001,
    parentLocationId: 2001,
    locationCode: 'A-01-01',
    locationName: 'A구역 01열',
    isActive: true,
    aliasName: null,
    locationLevelCode: null,
    isLeaf: false,
    systemRoleCode: null,
    hasItemRestriction: false,
    itemRestricted: false,
  },
  {
    locationId: 2003,
    warehouseId: 1001,
    parentLocationId: 2002,
    locationCode: 'A-01-01-01',
    locationName: 'A구역 01열 01단',
    isActive: true,
    aliasName: null,
    locationLevelCode: null,
    isLeaf: true,
    systemRoleCode: null,
    hasItemRestriction: false,
    itemRestricted: false,
  },
  {
    locationId: 2004,
    warehouseId: 1001,
    parentLocationId: null,
    locationCode: 'B-01',
    locationName: 'B구역',
    isActive: true,
    aliasName: null,
    locationLevelCode: null,
    isLeaf: true,
    systemRoleCode: null,
    hasItemRestriction: false,
    itemRestricted: false,
  },
];

export const plantFixtures: components['schemas']['Plant'][] = [
  {
    plantId: 11,
    legalEntityId: 1,
    plantCode: 'PLT-01',
    plantName: '1공장',
    timezoneCode: 'STANDARD',
    isActive: true,
  },
  {
    plantId: 12,
    legalEntityId: 1,
    plantCode: 'PLT-02',
    plantName: '2공장',
    timezoneCode: 'STANDARD',
    isActive: true,
  },
];

export const businessUnitFixtures: components['schemas']['BusinessUnit'][] = [
  {
    businessUnitId: 21,
    legalEntityId: 1,
    businessUnitCode: 'BU-01',
    businessUnitName: '생산본부',
    isActive: true,
  },
  {
    businessUnitId: 22,
    legalEntityId: 1,
    businessUnitCode: 'BU-02',
    businessUnitName: '물류본부',
    isActive: true,
  },
];

export const uomFixtures: components['schemas']['Uom'][] = [
  { uomId: 41, uomCode: 'EA', uomName: '개', decimalScale: 0, isActive: true },
  { uomId: 42, uomCode: 'BOX', uomName: '박스', decimalScale: 0, isActive: true },
];

export const lookupFixtures: LookupOptions = {
  plants: [
    { value: '11', label: '1공장' },
    { value: '12', label: '2공장' },
  ],
  businessUnits: [
    { value: '21', label: '생산본부' },
    { value: '22', label: '물류본부' },
  ],
  warehouseTypes: [
    { value: 'MATERIAL', label: '자재' },
    { value: 'PRODUCT', label: '제품' },
    { value: 'GENERAL', label: '일반' },
  ],
  reissueReasons: [{ value: 'DAMAGED', label: '라벨 훼손' }],
  replenishSources: [],
};

export const warehouseFormInitialValues: WarehouseFormValues = {
  plantId: '11',
  businessUnitId: '21',
  warehouseCode: 'WH-01',
  warehouseName: '1공장 자재창고',
  locationPrefix: 'K7PM',
  warehouseTypeCode: 'MATERIAL',
  isExternal: false,
  isDefect: false,
  replenishSourceWarehouseId: '',
};

export const locationFormInitialValues: LocationFormValues = {
  parentLocationId: '',
  locationCode: 'Z01',
  aliasName: '',
};

export const warehouseFieldErrorFixtures: Record<string, string> = {
  warehouseCode: messages.warehouseLocation.validation.codeDuplicated,
};

export const locationFieldErrorFixtures: Record<string, string> = {
  locationCode: messages.warehouseLocation.validation.required,
};
