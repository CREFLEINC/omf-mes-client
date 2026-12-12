import type { components } from '@omf-mes/api-client';

import { isSystemLocation } from '../../patterns/system-location';
import type { Location, LocationFormValues, Warehouse, WarehouseFormValues } from './types';

export const PRODUCTION_WAREHOUSE_TYPE = 'PRODUCTION';
const MATERIAL_WAREHOUSE_TYPE = 'MATERIAL';

type WarehouseUpdate = components['schemas']['WarehouseUpdate'];
type LocationUpdate = components['schemas']['LocationUpdate'];

const optionalIdToText = (id: number | null | undefined): string =>
  id === null || id === undefined ? '' : String(id);

export const warehouseToFormValues = (warehouse: Warehouse): WarehouseFormValues => ({
  plantId: String(warehouse.plantId),
  businessUnitId: String(warehouse.businessUnitId),
  warehouseCode: warehouse.warehouseCode,
  warehouseName: warehouse.warehouseName,
  locationPrefix: warehouse.locationPrefix,
  warehouseTypeCode: warehouse.warehouseTypeCode,
  isExternal: warehouse.isExternal,
  isDefect: warehouse.isDefect,
  replenishSourceWarehouseId: optionalIdToText(warehouse.replenishSourceWarehouseId),
});

export const emptyWarehouseFormValues = (): WarehouseFormValues => ({
  plantId: '',
  businessUnitId: '',
  warehouseCode: '',
  warehouseName: '',
  locationPrefix: '',
  warehouseTypeCode: '',
  isExternal: false,
  isDefect: false,
  replenishSourceWarehouseId: '',
});

export const toWarehouseUpdate = (values: WarehouseFormValues): WarehouseUpdate => ({
  businessUnitId: Number(values.businessUnitId),
  warehouseCode: values.warehouseCode.trim(),
  warehouseName: values.warehouseName.trim(),
  warehouseTypeCode: values.warehouseTypeCode,
  isExternal: values.isExternal,
  isDefect: values.isDefect,
  ...(values.warehouseTypeCode === PRODUCTION_WAREHOUSE_TYPE
    ? {
        replenishSourceWarehouseId:
          values.replenishSourceWarehouseId === ''
            ? null
            : Number(values.replenishSourceWarehouseId),
      }
    : {}),
});

type SourceCandidate = Pick<
  Warehouse,
  | 'warehouseId'
  | 'plantId'
  | 'warehouseCode'
  | 'warehouseName'
  | 'warehouseTypeCode'
  | 'isDefect'
  | 'isActive'
  | 'replenishSourceWarehouseId'
>;

export const replenishSourceOptions = (
  warehouses: readonly SourceCandidate[],
  self: { warehouseId: number; plantId: string; current: string },
): { value: string; label: string }[] => {
  const taken = new Set(
    warehouses
      .filter((w) => w.warehouseId !== self.warehouseId && w.replenishSourceWarehouseId !== null)
      .map((w) => w.replenishSourceWarehouseId),
  );
  return warehouses
    .filter(
      (w) =>
        String(w.warehouseId) === self.current ||
        (String(w.plantId) === self.plantId &&
          w.warehouseTypeCode === MATERIAL_WAREHOUSE_TYPE &&
          w.isActive &&
          !w.isDefect &&
          !taken.has(w.warehouseId)),
    )
    .map((w) => ({
      value: String(w.warehouseId),
      label: `${w.warehouseCode} · ${w.warehouseName}`,
    }));
};

export const locationToFormValues = (location: Location): LocationFormValues => ({
  parentLocationId: optionalIdToText(location.parentLocationId),
  locationCode: location.locationCode,
  aliasName: location.aliasName ?? '',
  itemRestricted: location.itemRestricted,
});

export const emptyLocationFormValues = (): LocationFormValues => ({
  parentLocationId: '',
  locationCode: '',
  aliasName: '',
});

export const locationAliasOrCode = (
  location: Pick<Location, 'locationCode' | 'aliasName'>,
): string => location.aliasName?.trim() || location.locationCode;

const trimmedAlias = (values: LocationFormValues): string | null =>
  values.aliasName.trim() === '' ? null : values.aliasName.trim();

const locationBody = (values: LocationFormValues, locationName: string): LocationUpdate => ({
  locationName,
  aliasName: trimmedAlias(values),
});

export const toLocationUpdate = (
  values: LocationFormValues,
  stored: Pick<Location, 'locationName' | 'aliasName' | 'systemRoleCode'> &
    Partial<Pick<Location, 'itemRestricted'>>,
): LocationUpdate => {
  const aliasChanged = trimmedAlias(values) !== (stored.aliasName?.trim() || null);
  const locationName =
    aliasChanged && !isSystemLocation(stored)
      ? (trimmedAlias(values) ?? values.locationCode.trim())
      : stored.locationName;
  const restrictChanged =
    values.itemRestricted !== undefined &&
    values.itemRestricted !== (stored.itemRestricted ?? false);
  return {
    ...locationBody(values, locationName),
    ...(restrictChanged ? { itemRestricted: values.itemRestricted } : {}),
  };
};

export const isSameWarehouseValues = (a: WarehouseFormValues, b: WarehouseFormValues): boolean =>
  a.plantId === b.plantId &&
  a.businessUnitId === b.businessUnitId &&
  a.warehouseCode === b.warehouseCode &&
  a.warehouseName === b.warehouseName &&
  a.locationPrefix === b.locationPrefix &&
  a.warehouseTypeCode === b.warehouseTypeCode &&
  a.isExternal === b.isExternal &&
  a.isDefect === b.isDefect &&
  a.replenishSourceWarehouseId === b.replenishSourceWarehouseId;

export const isSameLocationValues = (a: LocationFormValues, b: LocationFormValues): boolean =>
  a.parentLocationId === b.parentLocationId &&
  a.locationCode === b.locationCode &&
  a.aliasName === b.aliasName &&
  (a.itemRestricted ?? false) === (b.itemRestricted ?? false);
