import type { MaterialStock } from '@omf-mes/api-client';
import { Workbook } from 'exceljs';
import { describe, expect, it } from 'vitest';

import { EMPTY_FILTERS, hasBalanceOnlyFilter } from './filters';
import {
  lotStockState,
  materialStockState,
  toMaterialStockQuery,
  toWarehouseStocks,
} from './material-stock';
import { fillMaterialStockExport } from './material-stock-export';

const stock: MaterialStock = {
  itemId: 1,
  itemCode: 'SAMPLE-01',
  itemName: '합성 자재',
  itemSpec: null,
  itemTypeCode: 'RAW_MATERIAL',
  uomId: 1,
  uomCode: 'EA',
  onHandQty: 120,
  availableQty: 100,
  reservedQty: 0,
  pickedQty: 20,
  blockedQty: 0,
  inTransitQty: 0,
  openPurchaseQty: 50,
  lastTransactionAt: null,
  status: 'SHORT',
  unitRequiredQty: 2,
  requiredQty: 1000,
  regrindQty: 0,
  shortageQty: 900,
  producibleQty: 50,
};

describe('materialStockState', () => {
  it('완제품이 있을 때 소요량을 계산하지 못한 자재를 충분으로 보이지 않는다', () => {
    expect(materialStockState({ status: 'ENOUGH', requiredQty: null }, true)).toBe('unknown');
    expect(materialStockState({ status: 'ENOUGH', requiredQty: null }, false)).toBe('inStock');
    expect(materialStockState({ status: 'NONE', requiredQty: null }, true)).toBe('none');
    expect(materialStockState(stock, true)).toBe('short');
    expect(materialStockState({ status: 'NOT_REQUIRED', requiredQty: 0 }, true)).toBe(
      'notRequired',
    );
  });
});

describe('toMaterialStockQuery', () => {
  it('완제품이 없으면 생산 수량을 싣지 않는다', () => {
    expect(
      toMaterialStockQuery(
        { plantId: 7, warehouseId: null },
        { ...EMPTY_FILTERS, productionQty: '500' },
        null,
      ),
    ).toEqual({ plantId: 7 });
  });
});

describe('hasBalanceOnlyFilter', () => {
  it('자재 재고 조회가 받지 않는 조건이 걸렸는지 가린다', () => {
    expect(hasBalanceOnlyFilter({ ...EMPTY_FILTERS, finishedItem: '1', keyword: 'A' })).toBe(false);
    expect(hasBalanceOnlyFilter({ ...EMPTY_FILTERS, qualityStatus: 'HOLD' })).toBe(true);
    expect(hasBalanceOnlyFilter({ ...EMPTY_FILTERS, pendingOnly: true })).toBe(true);
  });
});

describe('toWarehouseStocks', () => {
  const warehouses = [
    { value: '1', label: '자재', isActive: true, plantId: 7, warehouseTypeCode: 'MATERIAL' },
    { value: '2', label: '생산', isActive: true, plantId: 7, warehouseTypeCode: 'PRODUCTION' },
    { value: '3', label: '불량', isActive: true, plantId: 7, warehouseTypeCode: 'DEFECT' },
    { value: '4', label: '남의 공장', isActive: true, plantId: 8, warehouseTypeCode: 'MATERIAL' },
  ];
  const row = (warehouseId: number, qty: number) => ({
    warehouseId,
    onHandQty: qty,
    availableQty: qty,
    inTransitQty: 0,
  });

  it('위치마다 나뉜 재고를 창고로 더하고 재고 없는 자재·생산 창고도 남긴다', () => {
    const rows = toWarehouseStocks(
      [row(2, 0.1), row(2, 0.2)],
      warehouses,
      { plantId: 7, warehouseId: null },
      '?',
    );

    expect(rows.map((each) => [each.label, each.onHandQty])).toEqual([
      ['생산', 0.3],
      ['자재', 0],
    ]);
  });

  it('창고를 골랐으면 그 창고만 낸다', () => {
    const rows = toWarehouseStocks([], warehouses, { plantId: 7, warehouseId: 3 }, '?');

    expect(rows.map((each) => each.label)).toEqual(['불량']);
  });
});

describe('lotStockState', () => {
  const none = {
    onHandQty: 0,
    inTransitQty: 0,
    blockedQty: 0,
    pickedQty: 0,
    reservedQty: 0,
    availableQty: 0,
  };

  it('쓸 수 있는 수량이 남았는지로 상태를 가른다', () => {
    expect(lotStockState(none)).toBe('used');
    expect(lotStockState({ ...none, inTransitQty: 5 })).toBe('inTransit');
    expect(lotStockState({ ...none, onHandQty: 5, blockedQty: 5 })).toBe('blocked');
    expect(lotStockState({ ...none, onHandQty: 5, pickedQty: 5 })).toBe('picked');
    expect(lotStockState({ ...none, onHandQty: 5, pickedQty: 2, availableQty: 3 })).toBe(
      'available',
    );
  });
});

describe('fillMaterialStockExport', () => {
  it('완제품이 없으면 소요량 열을 빼고 수량은 숫자로 적는다', () => {
    const withItem = fillMaterialStockExport(new Workbook(), [stock], true).worksheets[0];
    const without = fillMaterialStockExport(new Workbook(), [stock], false).worksheets[0];

    expect(withItem?.columnCount).toBe(15);
    expect(without?.columnCount).toBe(10);
    expect(without?.getCell('E2').value).toBe(120);
  });
});
