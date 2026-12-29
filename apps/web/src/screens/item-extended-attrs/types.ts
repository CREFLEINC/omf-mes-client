import type { components } from '@omf-mes/api-client';

export type Item = components['schemas']['Item'];
export type PageMeta = components['schemas']['PageMeta'];

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  code?: string;
  plantId?: number;
}

export interface SelectOption {
  value: string;
  label: string;
}

export interface ItemFilters {
  q: string;
  itemType: string;
  includeInactive: boolean;
  iqc: IqcFilter;
  productionWarehouse: string;
}

export type IqcFilter = '' | 'Y' | 'N';

export interface ItemAttrsFormValues {
  nameKo: string;
  nameVi: string;
  developmentItem: boolean;
  lotControlled: boolean;
  defaultLotStorageUomId: string;
  defaultProductionLotSize: string;
  defaultPackageUomId: string;
  defaultPackageCount: string;
  boxNumbered: boolean;
  cartLoadQty: string;
  serialControlTypeCode: string;
  shelfLifeManaged: boolean;
  shelfLifeDays: string;
  inspectionRequired: boolean;
  fifoPolicyCode: string;
  negativeStockAllowed: boolean;
  storageConditionCode: string;
  openedShelfLifeHours: string;
}
