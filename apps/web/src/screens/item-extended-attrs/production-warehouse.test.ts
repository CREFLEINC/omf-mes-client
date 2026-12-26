import type { components } from '@omf-mes/api-client';
import { describe, expect, it } from 'vitest';

import {
  canHaveProductionWarehouse,
  productionWarehouseOf,
  productionWarehouseSelectOptions,
  toProductionWarehouseOptions,
} from './production-warehouse';

type Warehouse = components['schemas']['Warehouse'];

const warehouse = (overrides: Partial<Warehouse>): Warehouse =>
  ({
    warehouseId: 1,
    warehouseCode: 'SYN-P1',
    warehouseName: '합성 창고',
    warehouseTypeCode: 'PRODUCTION',
    replenishSourceWarehouseId: null,
    isActive: true,
    ...overrides,
  }) as Warehouse;

describe('toProductionWarehouseOptions', () => {
  it('사용 중인 생산창고만 코드 순서로 남기고 받는 자재 창고 코드를 붙인다', () => {
    const options = toProductionWarehouseOptions([
      warehouse({ warehouseId: 2, warehouseCode: 'SYN-P2', replenishSourceWarehouseId: 9 }),
      warehouse({ warehouseId: 1, warehouseCode: 'SYN-P1' }),
      warehouse({ warehouseId: 3, warehouseCode: 'SYN-P3', isActive: false }),
      warehouse({ warehouseId: 9, warehouseCode: 'SYN-M9', warehouseTypeCode: 'RAW_MATERIAL' }),
    ]);

    expect(options.map(({ code, materialWarehouseCode }) => [code, materialWarehouseCode])).toEqual(
      [
        ['SYN-P1', null],
        ['SYN-P2', 'SYN-M9'],
      ],
    );
  });
});

describe('productionWarehouseOf', () => {
  it('화면의 공장에 정한 창고만 돌려준다', () => {
    const item = {
      productionWarehouses: [
        { plantId: 11, warehouseId: 1, warehouseCode: 'SYN-P1', warehouseName: 'A' },
        { plantId: 12, warehouseId: 2, warehouseCode: 'SYN-P2', warehouseName: 'B' },
      ],
    };

    expect(productionWarehouseOf(item, '12')?.warehouseCode).toBe('SYN-P2');
    expect(productionWarehouseOf(item, '13')).toBeUndefined();
  });
});

describe('productionWarehouseSelectOptions', () => {
  it('고를 수 없게 된 창고라도 지금 정한 값이면 목록에 남긴다', () => {
    const current = { plantId: 11, warehouseId: 7, warehouseCode: 'SYN-OLD', warehouseName: 'O' };

    expect(productionWarehouseSelectOptions([], current)).toEqual([
      { value: '7', label: 'SYN-OLD' },
    ]);
  });
});

describe('canHaveProductionWarehouse', () => {
  it.each([
    ['RAW_MATERIAL', true],
    ['MERCHANDISE', true],
    ['SEMI_FINISHED', false],
    ['FINISHED', false],
  ])('%s → %s', (itemTypeCode, expected) => {
    expect(canHaveProductionWarehouse(itemTypeCode)).toBe(expected);
  });
});
