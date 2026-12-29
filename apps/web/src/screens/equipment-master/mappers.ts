import type { components } from '@omf-mes/api-client';

import { hasTonnage } from './code-options';
import { isMeasurement } from './inspection-item-validation';
import type {
  CarriedEquipmentValues,
  Equipment,
  EquipmentFormValues,
  EquipmentGroup,
  EquipmentInspectionItem,
  GroupFormValues,
  InspectionItemFormValues,
} from './types';
import { registeredNameOf } from '../../patterns/vi-master-names';

type EquipmentGroupCreate = components['schemas']['EquipmentGroupCreate'];
type EquipmentGroupUpdate = components['schemas']['EquipmentGroupUpdate'];
type EquipmentCreate = components['schemas']['EquipmentCreate'];
type EquipmentUpdate = components['schemas']['EquipmentUpdate'];

const optionalIdToText = (id: number | null | undefined): string =>
  id === null || id === undefined ? '' : String(id);

const textToOptionalId = (value: string): number | null => (value === '' ? null : Number(value));

const textToOptionalNumber = (value: string): number | null =>
  value.trim() === '' ? null : Number(value);

export const NAME_VI_MAX = 200;
export const MODEL_NAME_MAX = 100;

const textOrNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

export const groupToFormValues = (group: EquipmentGroup): GroupFormValues => ({
  plantId: String(group.plantId),
  groupCode: group.groupCode,
  groupName: group.groupName,
  nameVi: group.nameVi ?? '',
  groupTypeCode: group.groupTypeCode,
  parentGroupId: optionalIdToText(group.parentGroupId),
  defaultFgLocationId: optionalIdToText(group.defaultFgLocationId),
  departmentId: optionalIdToText(group.departmentId),
  expectedStopPct: group.expectedStopPct == null ? '' : String(group.expectedStopPct),
});

export const emptyGroupFormValues = (): GroupFormValues => ({
  plantId: '',
  groupCode: '',
  groupName: '',
  nameVi: '',
  groupTypeCode: '',
  parentGroupId: '',
  defaultFgLocationId: '',
  departmentId: '',
  expectedStopPct: '',
});

export const toGroupUpdate = (
  values: GroupFormValues,
  codeEditable: boolean,
): EquipmentGroupUpdate => ({
  ...(codeEditable ? { groupCode: values.groupCode.trim() } : {}),
  groupName: values.groupName.trim(),
  nameVi: textOrNull(values.nameVi),
  groupTypeCode: values.groupTypeCode as EquipmentGroupUpdate['groupTypeCode'],
  parentGroupId: textToOptionalId(values.parentGroupId),
  defaultFgLocationId: textToOptionalId(values.defaultFgLocationId),
  departmentId: textToOptionalId(values.departmentId),
  expectedStopPct: textToOptionalNumber(values.expectedStopPct),
});

export const toGroupCreate = (values: GroupFormValues): EquipmentGroupCreate => ({
  ...toGroupUpdate(values, true),
  groupCode: values.groupCode.trim() === '' ? undefined : values.groupCode.trim(),
  plantId: Number(values.plantId),
});

export const isSameGroupValues = (a: GroupFormValues, b: GroupFormValues): boolean =>
  a.plantId === b.plantId &&
  a.groupCode === b.groupCode &&
  a.groupName === b.groupName &&
  a.nameVi === b.nameVi &&
  a.groupTypeCode === b.groupTypeCode &&
  a.parentGroupId === b.parentGroupId &&
  a.defaultFgLocationId === b.defaultFgLocationId &&
  a.departmentId === b.departmentId &&
  a.expectedStopPct.trim() === b.expectedStopPct.trim();

export const equipmentToFormValues = (equipment: Equipment): EquipmentFormValues => ({
  equipmentCode: equipment.equipmentCode,
  equipmentName: registeredNameOf(equipment, equipment.equipmentName),
  nameVi: equipment.nameVi ?? '',
  equipmentTypeCode: equipment.equipmentTypeCode,
  productionLineId: optionalIdToText(equipment.productionLineId),
  processId: optionalIdToText(equipment.processId),
  tonnage: optionalIdToText(equipment.tonnage),
  modelName: equipment.modelName ?? '',
  calibrationRequired: equipment.calibrationRequired,
});

export const carriedFrom = (equipment: Equipment): CarriedEquipmentValues => ({
  calibrationCycleTypeCode: equipment.calibrationCycleTypeCode ?? null,
  calibrationCycleInterval: equipment.calibrationCycleInterval ?? null,
  precisionValue: equipment.precisionValue ?? null,
  precisionUomId: equipment.precisionUomId ?? null,
});

export const emptyEquipmentFormValues = (productionLineId: string): EquipmentFormValues => ({
  equipmentCode: '',
  equipmentName: '',
  nameVi: '',
  equipmentTypeCode: '',
  productionLineId,
  processId: '',
  tonnage: '',
  modelName: '',
  calibrationRequired: false,
});

export const emptyCarriedValues = (): CarriedEquipmentValues => ({
  calibrationCycleTypeCode: null,
  calibrationCycleInterval: null,
  precisionValue: null,
  precisionUomId: null,
});

export const toEquipmentUpdate = (
  values: EquipmentFormValues,
  carried: CarriedEquipmentValues,
  codeEditable: boolean,
): EquipmentUpdate => ({
  ...(codeEditable ? { equipmentCode: values.equipmentCode.trim() } : {}),
  equipmentName: values.equipmentName.trim(),
  nameVi: textOrNull(values.nameVi),
  equipmentTypeCode: values.equipmentTypeCode,
  productionLineId: textToOptionalId(values.productionLineId),
  processId: textToOptionalId(values.processId),
  tonnage: hasTonnage(values.equipmentTypeCode) ? textToOptionalNumber(values.tonnage) : null,
  modelName: textOrNull(values.modelName),
  calibrationRequired: values.calibrationRequired,
  calibrationCycleTypeCode: carried.calibrationCycleTypeCode,
  calibrationCycleInterval: carried.calibrationCycleInterval,
  precisionValue: carried.precisionValue,
  precisionUomId: carried.precisionUomId,
});

export const toEquipmentCreate = (
  values: EquipmentFormValues,
  carried: CarriedEquipmentValues,
  plantId: number,
): EquipmentCreate => ({
  ...toEquipmentUpdate(values, carried, true),
  equipmentCode: values.equipmentCode.trim() === '' ? undefined : values.equipmentCode.trim(),
  plantId,
});

export const isSameEquipmentValues = (a: EquipmentFormValues, b: EquipmentFormValues): boolean =>
  a.equipmentCode === b.equipmentCode &&
  a.equipmentName === b.equipmentName &&
  a.nameVi === b.nameVi &&
  a.equipmentTypeCode === b.equipmentTypeCode &&
  a.productionLineId === b.productionLineId &&
  a.processId === b.processId &&
  a.tonnage.trim() === b.tonnage.trim() &&
  a.modelName === b.modelName &&
  a.calibrationRequired === b.calibrationRequired;

export const emptyInspectionItemValues = (plantId = ''): InspectionItemFormValues => ({
  plantId,
  itemCode: '',
  itemName: '',
  inspectionTypeCode: '',
  judgmentMethodCode: '',
  uomId: '',
  lowerLimit: '',
  upperLimit: '',
  requiredFlag: true,
  inspectionPoint: '',
  sequenceNo: '',
  isActive: true,
});

export const inspectionItemToFormValues = (
  item: EquipmentInspectionItem,
): InspectionItemFormValues => ({
  plantId: String(item.plantId),
  itemCode: item.itemCode,
  itemName: item.itemName,
  inspectionTypeCode: item.inspectionTypeCode,
  judgmentMethodCode: item.judgmentMethodCode,
  uomId: optionalIdToText(item.uomId),
  lowerLimit:
    item.lowerLimit === null || item.lowerLimit === undefined ? '' : String(item.lowerLimit),
  upperLimit:
    item.upperLimit === null || item.upperLimit === undefined ? '' : String(item.upperLimit),
  requiredFlag: item.requiredFlag,
  inspectionPoint: item.inspectionPoint ?? '',
  sequenceNo: String(item.sequenceNo),
  isActive: item.isActive,
});

const measurementFields = (values: InspectionItemFormValues) =>
  isMeasurement(values)
    ? {
        uomId: textToOptionalId(values.uomId),
        lowerLimit: textToOptionalNumber(values.lowerLimit),
        upperLimit: textToOptionalNumber(values.upperLimit),
      }
    : { uomId: null, lowerLimit: null, upperLimit: null };

const optionalText = (value: string): string | null => (value.trim() === '' ? null : value.trim());

export const toInspectionItemCreate = (
  values: InspectionItemFormValues,
): components['schemas']['EquipmentInspectionItemCreate'] => ({
  plantId: Number(values.plantId),
  itemCode: values.itemCode.trim(),
  itemName: values.itemName.trim(),
  inspectionTypeCode: values.inspectionTypeCode,
  judgmentMethodCode: values.judgmentMethodCode,
  ...measurementFields(values),
  requiredFlag: values.requiredFlag,
  inspectionPoint: optionalText(values.inspectionPoint),
  sequenceNo: Number(values.sequenceNo),
});

export const toInspectionItemUpdate = (
  values: InspectionItemFormValues,
  codeEditable: boolean,
): components['schemas']['EquipmentInspectionItemUpdate'] => ({
  ...(codeEditable ? { itemCode: values.itemCode.trim() } : {}),
  itemName: values.itemName.trim(),
  inspectionTypeCode: values.inspectionTypeCode,
  judgmentMethodCode: values.judgmentMethodCode,
  ...measurementFields(values),
  requiredFlag: values.requiredFlag,
  inspectionPoint: optionalText(values.inspectionPoint),
  sequenceNo: Number(values.sequenceNo),
  isActive: values.isActive,
});
