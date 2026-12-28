import type { MaterialStock } from '@omf-mes/api-client';
import { Workbook } from 'exceljs';
import { describe, expect, it } from 'vitest';

import { EMPTY_FILTERS, hasBalanceOnlyFilter } from './filters';
import {
  afterRequestQty,
  lotStockState,
  materialStockState,
  requestShortageQty,
  toIssueRequestShares,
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
  unpickedRequestQty: 130,
  lastTransactionAt: null,
  status: 'SHORT',
  unitRequiredQty: 2,
  requiredQty: 1000,
  regrindQty: 0,
  shortageQty: 900,
  producibleQty: 50,
};

describe('materialStockState', () => {
  it('1대 기준의 부족과 충분을 모두 재고 있음으로 보이고 계산하지 못한 자재는 따로 보인다', () => {
    expect(materialStockState(stock, true)).toBe('inStock');
    expect(materialStockState({ status: 'ENOUGH', requiredQty: 1 }, true)).toBe('inStock');
    expect(materialStockState({ status: 'ENOUGH', requiredQty: null }, true)).toBe('unknown');
    expect(materialStockState({ status: 'ENOUGH', requiredQty: null }, false)).toBe('inStock');
    expect(materialStockState({ status: 'NONE', requiredQty: null }, true)).toBe('none');
    expect(materialStockState({ status: 'NOT_REQUIRED', requiredQty: 0 }, true)).toBe(
      'notRequired',
    );
  });
});

describe('toMaterialStockQuery', () => {
  const scope = { plantId: 7, warehouseId: null };

  it('완제품만 싣고 생산 수량은 싣지 않는다', () => {
    expect(toMaterialStockQuery(scope, { ...EMPTY_FILTERS, finishedItem: '9301' }, null)).toEqual({
      plantId: 7,
      finishedItemId: 9301,
    });
  });

  it('완제품의 재고 있음은 1대 기준의 부족까지 함께 거른다', () => {
    const inStock = { ...EMPTY_FILTERS, stockStatus: 'ENOUGH' as const };

    expect(toMaterialStockQuery(scope, { ...inStock, finishedItem: '9301' }, null).status).toEqual([
      'SHORT',
      'ENOUGH',
    ]);
    expect(toMaterialStockQuery(scope, inStock, null).status).toEqual(['ENOUGH']);
  });

  it('부족이 많은 순서는 요청 후 잔량이 적은 순서로 부른다', () => {
    expect(toMaterialStockQuery(scope, EMPTY_FILTERS, 'shortageQty,desc').sort).toBe(
      'afterRequestQty,asc',
    );
    expect(toMaterialStockQuery(scope, EMPTY_FILTERS, 'shortageQty,asc').sort).toBe(
      'afterRequestQty,desc',
    );
    expect(toMaterialStockQuery(scope, EMPTY_FILTERS, 'itemCode,asc').sort).toBe('itemCode,asc');
  });
});

describe('requestShortageQty', () => {
  it('출고 요청이 가용보다 많은 만큼만 부족으로 센다', () => {
    expect(requestShortageQty({ availableQty: 100, unpickedRequestQty: 130 })).toBe(30);
    expect(requestShortageQty({ availableQty: 100, unpickedRequestQty: 40 })).toBe(0);
    expect(requestShortageQty({ availableQty: 0.1, unpickedRequestQty: 0.3 })).toBe(0.2);
    expect(requestShortageQty({ availableQty: 100 })).toBeNull();
  });
});

describe('afterRequestQty', () => {
  it('가용에서 출고 요청을 빼고 소수 오차를 남기지 않는다', () => {
    expect(afterRequestQty({ availableQty: 100, unpickedRequestQty: 130 })).toBe(-30);
    expect(afterRequestQty({ availableQty: 0.3, unpickedRequestQty: 0.1 })).toBe(0.2);
  });

  it('요청 수량을 모르면 잔량을 지어내지 않는다', () => {
    expect(afterRequestQty({ availableQty: 100 })).toBeNull();
  });
});

describe('toIssueRequestShares', () => {
  const request = {
    materialIssueRequestId: 1,
    issueRequestNo: 'MIR-1',
    requestTypeCode: 'WORK_ORDER' as const,
    workOrderId: 11,
    workOrderNo: 'WO-1',
    issueWorkDate: '2026-12-20',
    plannedQty: 40,
    shortageQty: 0,
  };
  const row = {
    sourceWarehouseId: 3,
    sourceWarehouseName: '합성 창고',
    itemId: 1,
    itemCode: 'SAMPLE-01',
    itemName: '합성 자재',
    availableQty: 0,
    plannedQty: 40,
    freeQty: 0,
    shortageQty: 0,
  };

  it('창고마다 나뉜 요청을 출고 작업일이 이른 순서로 펴고 모두 피킹한 요청은 뺀다', () => {
    const shares = toIssueRequestShares([
      {
        ...row,
        requests: [
          { ...request, materialIssueRequestId: 2, issueRequestNo: 'MIR-2', issueWorkDate: null },
          { ...request, materialIssueRequestId: 3, issueRequestNo: 'MIR-3', plannedQty: 0 },
          request,
        ],
      },
      {
        ...row,
        sourceWarehouseId: 4,
        requests: [
          {
            ...request,
            materialIssueRequestId: 4,
            issueRequestNo: 'MIR-4',
            issueWorkDate: '2026-12-18',
          },
        ],
      },
    ]);

    expect(shares.map((share) => share.requestNo)).toEqual(['MIR-4', 'MIR-1', 'MIR-2']);
    expect(shares.map((share) => share.warehouseId)).toEqual([4, 3, 3]);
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
    expect(without?.columnCount).toBe(13);
    expect(without?.getCell('E2').value).toBe(120);
    expect(without?.getCell('G2').value).toBe(130);
    expect(without?.getCell('H2').value).toBe(-30);
    expect(without?.getCell('I2').value).toBe(30);
  });
});
