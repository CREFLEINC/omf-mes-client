import { describe, expect, it } from 'vitest';

import {
  remainingItemsOf,
  shortDueOf,
  supplierOrdersOf,
  warehouseCodesOf,
  type ExpectedOrder,
  type ExpectedOrderDetail,
} from './expected';

type Line = ExpectedOrderDetail['lines'][number];

const line = (lineNo: number, over: Partial<Line> = {}): Line =>
  ({
    lineNo,
    itemId: 1,
    uomId: 1,
    orderedQty: 100,
    receivedQty: 0,
    cancelledAt: null,
    erpStorageLocationCode: null,
    ...over,
  }) as Line;

const order = (purchaseOrderId: number, supplierId: number): ExpectedOrder =>
  ({ purchaseOrderId, supplierId, supplierName: `공급사 ${String(supplierId)}` }) as ExpectedOrder;

describe('입하 예정 발주', () => {
  it('공급사별로 묶고 행 번호는 이어서 매긴다', () => {
    const groups = supplierOrdersOf([order(11, 1), order(12, 2), order(13, 1)]);

    expect(
      groups.map((group) => [
        group.supplierName,
        group.rows.map(({ no, order: each }) => [no, each.purchaseOrderId]),
      ]),
    ).toEqual([
      [
        '공급사 1',
        [
          [1, 11],
          [2, 13],
        ],
      ],
      ['공급사 2', [[3, 12]]],
    ]);
  });

  it('같은 품목은 남은 수량을 더하고, 다 들어온 것과 취소된 것은 뺀다', () => {
    expect(
      remainingItemsOf([
        line(3, { itemId: 2, orderedQty: 50, receivedQty: 20 }),
        line(1, { orderedQty: 100, receivedQty: 40 }),
        line(2, { orderedQty: 10 }),
        line(4, { itemId: 3, receivedQty: 120 }),
        line(5, { itemId: 4, cancelledAt: '2026-12-01T00:00:00Z' }),
        line(6, { uomId: 9, orderedQty: 5 }),
      ]),
    ).toEqual([
      { itemId: 1, uomId: 1, remainingQty: 70 },
      { itemId: 2, uomId: 1, remainingQty: 30 },
      { itemId: 1, uomId: 9, remainingQty: 5 },
    ]);
  });

  it('창고는 남은 품목의 것만 한 번씩 보인다', () => {
    expect(
      warehouseCodesOf([
        line(1, { erpStorageLocationCode: 'WH-B' }),
        line(2, { erpStorageLocationCode: 'WH-A' }),
        line(3, { erpStorageLocationCode: 'WH-B' }),
        line(4, { erpStorageLocationCode: 'WH-C', receivedQty: 100 }),
        line(5),
      ]),
    ).toEqual(['WH-A', 'WH-B']);
  });

  it('납기는 연도 두 자리까지 보인다', () => {
    expect(shortDueOf('2026-12-16')).toBe('26-12-16');
    expect(shortDueOf(null)).toBe('');
  });
});
