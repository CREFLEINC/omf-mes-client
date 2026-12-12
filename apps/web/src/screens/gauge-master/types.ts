import type { components } from '@omf-mes/api-client';

export type Equipment = components['schemas']['Equipment'];

export interface GaugeFilters {
  q: string;
  plantId: string;
  equipmentTypeCode: string;
  overdueOnly: boolean;
  status: GaugeStatusFilter;
}

export type GaugeStatusFilter = 'active' | 'inactive' | 'disposed' | 'all';

export interface GaugeFormValues {
  equipmentCode: string;
  equipmentName: string;
  equipmentTypeCode: string;
  plantId: string;
  calibrationRequired: boolean;
  calibrationCycleTypeCode: string;
  calibrationCycleInterval: string;
  precisionValue: string;
  precisionUomId: string;
}

export interface CarriedGaugeValues {
  productionLineId: number | null;
  processId: number | null;
}
