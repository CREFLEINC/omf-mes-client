import { named } from '@omf-mes/i18n';

import type { WorkOrder } from './types';
import { formatPlantDateTime } from '../../patterns/plant-time';
import { localName } from '../../patterns/master-name';

const QTY_FORMAT = new Intl.NumberFormat('ko-KR');

export const dateTimeText = (value: string | undefined): string | null => {
  if (value === undefined || value === '') return null;

  return formatPlantDateTime(value) ?? value;
};

export const qtyNumber = (value: number | undefined): string | null =>
  value === undefined ? null : QTY_FORMAT.format(value);

export const qtyText = (value: number | undefined, uomCode?: string | null): string | null => {
  const formatted = qtyNumber(value);
  if (formatted === null) return null;

  return uomCode === undefined || uomCode === null ? formatted : `${formatted} ${uomCode}`;
};

export const itemText = (workOrder: WorkOrder): string | null =>
  (workOrder.itemCode ?? '').trim() || null;

export const itemNameText = (workOrder: WorkOrder): string =>
  (workOrder.itemName ?? '').trim() || (itemText(workOrder) ?? workOrder.workOrderNo);

export const plannedEquipmentText = (workOrder: WorkOrder): string | null => {
  const code = (workOrder.plannedEquipmentCode ?? '').trim();

  return code === ''
    ? null
    : named(localName(workOrder.plannedEquipmentName, workOrder.plannedEquipmentNameVi), code);
};

export const isOtherEquipment = (workOrder: WorkOrder, equipmentId: number | null): boolean =>
  equipmentId !== null &&
  workOrder.plannedEquipmentId !== undefined &&
  workOrder.plannedEquipmentId !== equipmentId;

export const isOtherLine = (workOrder: WorkOrder, equipmentLineId: number | null): boolean =>
  equipmentLineId !== null &&
  workOrder.plannedEquipmentId == null &&
  workOrder.productionLineId != null &&
  workOrder.productionLineId !== equipmentLineId;

export const hasNoAssignment = (workOrder: WorkOrder): boolean =>
  workOrder.plannedEquipmentId == null &&
  workOrder.plannedMoldId == null &&
  workOrder.plannedShiftId == null;
