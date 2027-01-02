import { describe, expect, it } from 'vitest';

import {
  receivedItemRowsOf,
  receivedItemsOf,
  type ShopfloorReceipt,
  type ShopfloorReceiptLine,
} from './receipt-cancel';

const line = (overrides: Partial<ShopfloorReceiptLine>): ShopfloorReceiptLine =>
  ({
    itemId: 1,
    itemCode: 'ABC-1',
    itemName: '커버',
    lotId: 10,
    uomId: 9,
    issuedQty: 100,
    receivedQty: 100,
    varianceQty: 0,
    ...overrides,
  }) as ShopfloorReceiptLine;

const receipt = (lines: ShopfloorReceiptLine[]): ShopfloorReceipt =>
  ({ shopfloorReceiptId: 1, lines }) as unknown as ShopfloorReceipt;

describe('receivedItemsOf', () => {
  it('같은 품목과 단위를 묶어 받은 수량과 모자란 수량을 더한다', () => {
    const [cover, coverInBox, ...rest] = receivedItemsOf([
      line({}),
      line({ lotId: 11, receivedQty: 60, varianceQty: 40 }),
      line({ uomId: 8, receivedQty: 3 }),
    ]);

    expect(rest).toEqual([]);
    expect(cover).toMatchObject({ itemCode: 'ABC-1', lotCount: 2, qty: 160, shortQty: 40 });
    expect(coverInBox).toMatchObject({ uomId: 8, lotCount: 1, qty: 3, shortQty: 0 });
  });

  it('받지 못한 LOT 은 개수에 넣지 않는다', () => {
    const [item] = receivedItemsOf([
      line({}),
      line({ lotId: 11, receivedQty: 0, varianceQty: 100 }),
    ]);

    expect(item).toMatchObject({ lotCount: 1, qty: 100, shortQty: 100 });
  });
});

describe('receivedItemRowsOf', () => {
  const codesOf = (lines: ShopfloorReceiptLine[], term = '') =>
    receivedItemRowsOf([receipt(lines)], new Map(), term).map(({ item }) => item.itemCode);
  const cover = line({});
  const missing = line({ itemId: 2, itemCode: 'ABC-2', receivedQty: 0, varianceQty: 100 });

  it('받은 품목만 보이고, 모두 0으로 받은 입고는 취소할 수 있게 그대로 보인다', () => {
    expect(codesOf([cover, missing])).toEqual(['ABC-1']);
    expect(codesOf([missing])).toEqual(['ABC-2']);
  });

  it('품목코드와 품목명으로 찾는다', () => {
    const other = line({ itemId: 3, itemCode: 'XYZ-3', itemName: '나사' });

    expect(codesOf([cover, other], ' abc ')).toEqual(['ABC-1']);
    expect(codesOf([cover, other], '나사')).toEqual(['XYZ-3']);
  });
});
