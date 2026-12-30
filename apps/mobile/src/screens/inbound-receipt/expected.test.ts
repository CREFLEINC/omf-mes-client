import { describe, expect, it } from 'vitest';

import {
  dueRangeOf,
  expectedSuppliersOf,
  remainingItemsOf,
  type ExpectedOrder,
  type RemainingItems,
} from './expected';

const item = (
  itemId: number,
  over: Partial<RemainingItems['items'][number]> = {},
): RemainingItems['items'][number] => ({
  itemId,
  itemCode: `SYN-${String(itemId)}`,
  itemName: '합성 캡',
  uomId: 1,
  uomCode: 'EA',
  remainingQty: 100,
  shortageQty: 0,
  shortageDate: null,
  ...over,
});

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

  it('생산에 부족한 품목을 필요일이 이른 순으로 맨 위에 놓고, 나머지는 받은 순서로 둔다', () => {
    const items = remainingItemsOf({
      items: [
        item(5),
        item(1),
        item(2, { shortageQty: 40, shortageDate: '2026-12-29' }),
        item(3, { shortageQty: 10, shortageDate: '2026-12-26' }),
      ],
    });

    expect(items.map((each) => each.itemId)).toEqual([3, 2, 5, 1]);
    expect(items[0]?.shortage).toEqual({ qty: 10, date: '2026-12-26' });
    expect(items[2]?.shortage).toBeNull();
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
