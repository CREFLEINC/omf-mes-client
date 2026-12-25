import { describe, expect, it } from 'vitest';

import { warehouseStocksOf } from './warehouse-stocks';

const row = (warehouseId: number | null, onHandQty: number, availableQty: number) => ({
  warehouseId,
  warehouseName: `창고 ${String(warehouseId)}`,
  onHandQty,
  availableQty,
  uomId: 7,
});

describe('warehouseStocksOf', () => {
  it('창고마다 더하고 가용이 많은 창고부터 늘어놓는다', () => {
    const stocks = warehouseStocksOf([
      row(1, 100, 0),
      row(2, 0.1, 0.1),
      row(2, 0.2, 0.2),
      row(3, 5, 5),
    ]);

    expect(stocks.map((each) => [each.warehouseId, each.onHandQty, each.availableQty])).toEqual([
      [3, 5, 5],
      [2, 0.3, 0.3],
      [1, 100, 0],
    ]);
  });

  it('현재고가 없는 창고와 창고를 모르는 재고는 뺀다', () => {
    expect(warehouseStocksOf([row(1, 0, 0), row(null, 9, 9)])).toEqual([]);
  });
});
