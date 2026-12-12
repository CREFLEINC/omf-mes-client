import type { components } from '@omf-mes/api-client';

import type { LookupSource } from '../../patterns/lookup-display';

export type Warehouse = components['schemas']['Warehouse'];
export type Location = components['schemas']['Location'];
export type LocationItem = components['schemas']['LocationItem'];

export type { WarehouseFilters } from '../../patterns/warehouse-filter-bar';

export interface WarehouseFormValues {
  plantId: string;
  businessUnitId: string;
  warehouseCode: string;
  warehouseName: string;
  locationPrefix: string;
  warehouseTypeCode: string;
  isExternal: boolean;
  isDefect: boolean;
  replenishSourceWarehouseId: string;
}

export interface LocationFormValues {
  parentLocationId: string;
  locationCode: string;
  aliasName: string;
  itemRestricted?: boolean;
}

export interface LookupOptions {
  plants: { value: string; label: string }[];
  businessUnits: { value: string; label: string }[];
  warehouseTypes: { value: string; label: string }[];
  reissueReasons: { value: string; label: string }[];
  replenishSources: { value: string; label: string }[];
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
}

export interface LookupSources {
  plants: LookupSource<LookupEntry>;
  businessUnits: LookupSource<LookupEntry>;
  uoms: LookupSource<LookupEntry>;
  warehouseTypes: LookupSource<LookupEntry>;
  reissueReasons: LookupSource<LookupEntry>;
}
