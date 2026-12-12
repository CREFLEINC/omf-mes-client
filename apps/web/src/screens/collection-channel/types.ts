import type { components } from '@omf-mes/api-client';

export type CollectionChannel = components['schemas']['CollectionChannel'];
export type Equipment = components['schemas']['Equipment'];
export type PageMeta = components['schemas']['PageMeta'];
export type InspectionPlan = components['schemas']['InspectionPlan'];
export type InspectionPlanVersion = components['schemas']['InspectionPlanVersion'];
export type InspectionItemSpec = components['schemas']['InspectionItemSpec'];
export type CollectionChannelObservation = components['schemas']['CollectionChannelObservation'];

export interface EquipmentFilters {
  q: string;
  plantId: string;
}

export interface ChannelFilters {
  includeInactive: boolean;
  unmappedOnly: boolean;
}

export interface ChannelFormValues {
  channelKey: string;
  signalName: string;
  unitCode: string;
  inspectionItemId: number | null;
  itemId: number | null;
  processId: number | null;
}

export interface ItemPickerPath {
  inspectionPlanId: number | null;
  inspectionPlanVersionId: number | null;
}
