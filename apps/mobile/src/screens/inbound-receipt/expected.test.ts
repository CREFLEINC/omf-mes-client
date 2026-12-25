import { describe, expect, it } from 'vitest';

import {
  dueRangeOf,
  expectedSuppliersOf,
  remainingItemsOf,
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

const detail = (...lines: Line[]): ExpectedOrderDetail => ({ lines }) as ExpectedOrderDetail;

const order = (
  purchaseOrderId: number,
  supplierId: number,
  over: Partial<ExpectedOrder> = {},
): ExpectedOrder =>
  ({
    purchaseOrderId,
    purchaseOrderNo: `PO-${String(purchaseOrderId)}`,
    supplierId,
    supplierName: `공급사 ${String(supplierId)}`,
    expectedReceiptDate: '2026-12-16',
    remainingQtyTotal: 100,
    uomCode: 'EA',
    ...over,
  }) as ExpectedOrder;

describe('입하 예정 공급사', () => {
  it('같은 공급사의 발주를 하나로 묶어 남은 수량을 더한다', () => {
    const suppliers = expectedSuppliersOf([
      order(11, 1, { expectedReceiptDate: '2026-12-23' }),
      order(12, 2),
      order(13, 1, { remainingQtyTotal: 50 }),
    ]);

    expect(suppliers).toEqual([
      {
        supplierId: 1,
        supplierName: '공급사 1',
        orders: [
          { purchaseOrderId: 11, purchaseOrderNo: 'PO-11' },
          { purchaseOrderId: 13, purchaseOrderNo: 'PO-13' },
        ],
        dues: ['2026-12-16', '2026-12-23'],
        remaining: { qty: 150, uomCode: 'EA' },
      },
      expect.objectContaining({ supplierId: 2, remaining: { qty: 100, uomCode: 'EA' } }),
    ]);
  });

  it('단위가 다른 발주가 섞이면 남은 수량을 더하지 않는다', () => {
    expect(expectedSuppliersOf([order(1, 1), order(2, 1, { uomCode: 'KG' })])[0]?.remaining).toBe(
      null,
    );
    expect(
      expectedSuppliersOf([order(1, 1), order(2, 1, { uomCode: null, remainingQtyTotal: null })])[0]
        ?.remaining,
    ).toBe(null);
  });

  it('여러 발주의 같은 품목은 남은 수량을 더하고, 다 들어온 것과 취소된 것은 뺀다', () => {
    expect(
      remainingItemsOf([
        detail(
          line(3, { itemId: 2, orderedQty: 50, receivedQty: 20 }),
          line(1, { orderedQty: 100, receivedQty: 40 }),
          line(4, { itemId: 3, receivedQty: 120 }),
        ),
        detail(
          line(1, { orderedQty: 10 }),
          line(2, { itemId: 4, cancelledAt: '2026-12-01T00:00:00Z' }),
          line(3, { uomId: 9, orderedQty: 5 }),
        ),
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
        detail(
          line(1, { erpStorageLocationCode: 'WH-B' }),
          line(2, { erpStorageLocationCode: 'WH-A' }),
        ),
        detail(
          line(1, { erpStorageLocationCode: 'WH-B' }),
          line(2, { erpStorageLocationCode: 'WH-C', receivedQty: 100 }),
          line(3),
        ),
      ]),
    ).toEqual(['WH-A', 'WH-B']);
  });

  it('납기가 여럿이면 가장 이른 날과 가장 늦은 날을 보인다', () => {
    expect(dueRangeOf(['2026-12-16'])).toEqual(['26-12-16']);
    expect(dueRangeOf(['2025-12-30', '2026-01-02', '2026-01-05'])).toEqual([
      '25-12-30',
      '~26-01-05',
    ]);
    expect(dueRangeOf([])).toEqual([]);
  });
});
