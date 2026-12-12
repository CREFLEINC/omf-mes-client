import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type Plant = components['schemas']['Plant'];
type Warehouse = components['schemas']['Warehouse'];
type WarehouseCreate = components['schemas']['WarehouseCreate'];

export const IN_PROCESS_WAREHOUSE_TYPE = 'IN_PROCESS';

export interface WarehouseCreateValues {
  plantId: string;
  warehouseCode: string;
  warehouseName: string;
}

export type WarehouseCreateField = keyof WarehouseCreateValues;

export const WAREHOUSE_CREATE_FIELDS: readonly WarehouseCreateField[] = [
  'plantId',
  'warehouseCode',
  'warehouseName',
];

export const createDefaultsOf = (plant: Plant | undefined): WarehouseCreateValues => ({
  plantId: plant === undefined ? '' : String(plant.plantId),
  warehouseCode: plant === undefined ? '' : `WIP-${plant.plantCode}`,
  warehouseName: messages.warehouseLocation.warehouseCreate.defaultName,
});

export const activeInProcessOf = (
  warehouses: readonly Warehouse[],
  plantId: string,
): Warehouse | null =>
  warehouses.find(
    (warehouse) =>
      warehouse.isActive &&
      warehouse.warehouseTypeCode === IN_PROCESS_WAREHOUSE_TYPE &&
      String(warehouse.plantId) === plantId,
  ) ?? null;

export const validateWarehouseCreate = (
  values: WarehouseCreateValues,
): Partial<Record<WarehouseCreateField, string>> => {
  const errors: Partial<Record<WarehouseCreateField, string>> = {};
  for (const field of WAREHOUSE_CREATE_FIELDS) {
    if (values[field].trim() === '') errors[field] = messages.warehouseLocation.validation.required;
  }
  return errors;
};

export type PlantWithUnit = Plant & { businessUnitId: number };

export const hasBusinessUnit = (plant: Plant): plant is PlantWithUnit =>
  typeof plant.businessUnitId === 'number';

export const toWarehouseCreate = (
  values: WarehouseCreateValues,
  plant: PlantWithUnit,
): WarehouseCreate => ({
  plantId: plant.plantId,
  businessUnitId: plant.businessUnitId,
  warehouseCode: values.warehouseCode.trim(),
  warehouseName: values.warehouseName.trim(),
  warehouseTypeCode: IN_PROCESS_WAREHOUSE_TYPE,
  isExternal: false,
  isDefect: false,
});
