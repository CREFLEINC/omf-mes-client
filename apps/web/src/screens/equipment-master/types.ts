import type { components } from '@omf-mes/api-client';

import type { LookupSource } from '../../patterns/lookup-display';

export type EquipmentGroup = components['schemas']['EquipmentGroup'];
export type Equipment = components['schemas']['Equipment'];
export type EquipmentInspectionItem = components['schemas']['EquipmentInspectionItem'];
export type InspectionItemAssignment = components['schemas']['InspectionItemAssignment'];
export type InspectionItemAssignmentInput = components['schemas']['InspectionItemAssignmentInput'];
export type EquipmentInspectionAssignments =
  components['schemas']['EquipmentInspectionItemAssignmentsResponse'];

export interface GroupFormValues {
  plantId: string;
  groupCode: string;
  groupName: string;
  nameVi: string;
  groupTypeCode: string;
  parentGroupId: string;
  defaultFgLocationId: string;
  departmentId: string;
  expectedStopPct: string;
}

export interface EquipmentFilters {
  q: string;
  equipmentTypeCode: string;
  productionLineId: string;
  calibrationRequired: boolean;
  includeInactive: boolean;
  includeDisposed: boolean;
}

export interface EquipmentFormValues {
  equipmentCode: string;
  equipmentName: string;
  nameVi: string;
  equipmentTypeCode: string;
  productionLineId: string;
  processId: string;
  tonnage: string;
  modelName: string;
  calibrationRequired: boolean;
}

export interface CarriedEquipmentValues {
  calibrationCycleTypeCode: string | null;
  calibrationCycleInterval: number | null;
  precisionValue: number | null;
  precisionUomId: number | null;
}

export interface GroupFilters {
  q: string;
  plantId: string;
  includeInactive: boolean;
}

export interface LookupEntry {
  value: string;
  label: string;
  isActive: boolean;
  plantId?: number;
}

export interface LookupSources {
  plants: LookupSource<LookupEntry>;
  processes: LookupSource<LookupEntry>;
}

export interface AssignmentDraftRow {
  equipmentInspectionItemId: number;
  itemCode: string;
  itemName: string;
  inspectionTypeCode: string;
  cycleTypeCode: string;
  cycleInterval: string;
  cycleBaseDate: string;
  isActive: boolean;
}

export interface InspectionItemFilters {
  q: string;
  inspectionTypeCode: string;
  includeInactive: boolean;
}

export type InspectionItemDetail = components['schemas']['EquipmentInspectionItemDetailResponse'];

export interface InspectionItemFormValues {
  plantId: string;
  itemCode: string;
  itemName: string;
  inspectionTypeCode: string;
  judgmentMethodCode: string;
  uomId: string;
  lowerLimit: string;
  upperLimit: string;
  requiredFlag: boolean;
  inspectionPoint: string;
  sequenceNo: string;
  isActive: boolean;
}
