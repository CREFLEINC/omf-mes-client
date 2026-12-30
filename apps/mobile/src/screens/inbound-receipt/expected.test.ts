import { describe, expect, it } from 'vitest';

import {
  dueRangeOf,
  expectedSuppliersOf,
  remainingItemsOf,
  warehouseCodesOf,
  type ExpectedLine,
  type ExpectedOrder,
} from './expected';

const line = (over: Partial<ExpectedLine> = {}): ExpectedLine =>
  ({
    itemId: 1,
    itemCode: 'SYN-1',
    itemName: '합성 캡',
    uomId: 1,
    uomCode: 'EA',
    remainingQty: 100,
    erpStorageLocationCode: null,
    ...over,
  }) as ExpectedLine;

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
          { purchaseOrderId: 13, purchaseOrderNo: 'PO-13', due: '2026-12-16' },
          { purchaseOrderId: 11, purchaseOrderNo: 'PO-11', due: '2026-12-23' },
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

  it('여러 발주의 같은 품목은 남은 수량을 더하고, 단위가 다르면 나누고, 다 들어온 것은 뺀다', () => {
    expect(
      remainingItemsOf([
        line({ remainingQty: 60 }),
        line({ itemId: 2, itemCode: 'SYN-2', itemName: '합성 핀', remainingQty: 30 }),
        line({ itemId: 3, remainingQty: 0 }),
        line({ remainingQty: 10 }),
        line({ uomId: 9, uomCode: 'KG', remainingQty: 5 }),
      ]),
    ).toEqual([
      {
        itemId: 1,
        itemCode: 'SYN-1',
        itemName: '합성 캡',
        uomId: 1,
        uomCode: 'EA',
        remainingQty: 70,
        shortage: null,
      },
      {
        itemId: 2,
        itemCode: 'SYN-2',
        itemName: '합성 핀',
        uomId: 1,
        uomCode: 'EA',
        remainingQty: 30,
        shortage: null,
      },
      {
        itemId: 1,
        itemCode: 'SYN-1',
        itemName: '합성 캡',
        uomId: 9,
        uomCode: 'KG',
        remainingQty: 5,
        shortage: null,
      },
    ]);
  });

  it('생산에 부족한 품목을 필요일이 이른 순으로 맨 위에 놓는다', () => {
    const items = remainingItemsOf([
      line(),
      line({ itemId: 2, shortageQty: 40, shortageDate: '2026-12-29' }),
      line({ itemId: 3, shortageQty: 10, shortageDate: '2026-12-26' }),
      line({ itemId: 4, shortageQty: 10, shortageDate: '2026-12-26', remainingQty: 0 }),
    ]);

    expect(items.map((item) => item.itemId)).toEqual([3, 2, 1]);
    expect(items[0]?.shortage).toEqual({ qty: 10, date: '2026-12-26' });
  });

  it('창고는 남은 품목의 것만 한 번씩 보인다', () => {
    expect(
      warehouseCodesOf([
        line({ erpStorageLocationCode: 'WH-B' }),
        line({ erpStorageLocationCode: 'WH-A' }),
        line({ erpStorageLocationCode: 'WH-B' }),
        line({ erpStorageLocationCode: 'WH-C', remainingQty: 0 }),
        line(),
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
