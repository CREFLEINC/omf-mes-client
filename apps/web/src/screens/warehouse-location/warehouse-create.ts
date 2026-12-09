import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type Plant = components['schemas']['Plant'];
type Warehouse = components['schemas']['Warehouse'];
type WarehouseCreate = components['schemas']['WarehouseCreate'];

/** 재공창고 — 생산 실적이 재공 재고를 잡는 창고(서버 `IN_PROCESS_WAREHOUSE`). MES 에서 만드는 유일한 창고 유형이다. */
export const IN_PROCESS_WAREHOUSE_TYPE = 'IN_PROCESS';

/** 「+ 재공창고」 창의 입력. 유형은 재공창고로 고정이라 칸이 없다. */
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

/** 공장을 고르면 채울 기본값 — 코드는 `WIP-{공장 코드}`, 이름은 「재공창고」. 사람이 고칠 수 있다. */
export const createDefaultsOf = (plant: Plant | undefined): WarehouseCreateValues => ({
  plantId: plant === undefined ? '' : String(plant.plantId),
  warehouseCode: plant === undefined ? '' : `WIP-${plant.plantCode}`,
  warehouseName: messages.warehouseLocation.warehouseCreate.defaultName,
});

/** 그 공장에서 사용 중인 재공창고. 서버도 공장에 하나만 받는다(`assertSingleInProcess`). */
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

/** 보내기 전에 잡는 빈칸. 앞뒤 공백만 있는 값도 비었다. */
export const validateWarehouseCreate = (
  values: WarehouseCreateValues,
): Partial<Record<WarehouseCreateField, string>> => {
  const errors: Partial<Record<WarehouseCreateField, string>> = {};
  for (const field of WAREHOUSE_CREATE_FIELDS) {
    if (values[field].trim() === '') errors[field] = messages.warehouseLocation.validation.required;
  }
  return errors;
};

/** 사업부에 매인 공장 — 창고는 공장과 그 사업부를 함께 싣는다. 사업부 없는 공장에는 만들지 않는다. */
export type PlantWithUnit = Plant & { businessUnitId: number };

export const hasBusinessUnit = (plant: Plant): plant is PlantWithUnit =>
  typeof plant.businessUnitId === 'number';

/**
 * 등록 본문. 사업부는 공장의 사업부를 싣는다. 창고 위치 코드는 보내지 않는다 — 서버가 지어 넣는다.
 * 외부 · 불량 창고가 아니다.
 */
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
