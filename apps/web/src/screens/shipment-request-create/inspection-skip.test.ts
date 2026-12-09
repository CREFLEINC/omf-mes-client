import { describe, expect, it } from 'vitest';

import { skippedItemRowsOf } from './inspection-skip';

const labelOf = (itemId: number) => ({
  code: `CODE-${String(itemId)}`,
  name: `이름 ${String(itemId)}`,
});
const uomCodeOf = (uomId: number) => (uomId === 8401 ? 'EA' : uomId === 8402 ? 'BOX' : '');

describe('skippedItemRowsOf — 확인 창에 보일 생략 품목', () => {
  it('검사를 켰고 기준이 없는 품목만, 품목마다 한 줄로 배정을 더한다(창고별로 나눈 줄)', () => {
    const rows = skippedItemRowsOf(
      [
        { itemId: 1, uomId: 8401, allocatedQty: 1200, shippingInspectionRequired: true },
        { itemId: 1, uomId: 8401, allocatedQty: 300, shippingInspectionRequired: true },
        { itemId: 2, uomId: 8401, allocatedQty: 50, shippingInspectionRequired: false },
        { itemId: 3, uomId: 8401, allocatedQty: 70, shippingInspectionRequired: true },
      ],
      new Set([1, 2]),
      labelOf,
      uomCodeOf,
    );

    expect(rows).toEqual([
      { key: '1:8401', itemCode: 'CODE-1', itemName: '이름 1', allocatedQty: '1,500 EA' },
    ]);
  });

  it('단위가 다른 줄은 더하지 않고 단위마다 따로 둔다', () => {
    const rows = skippedItemRowsOf(
      [
        { itemId: 1, uomId: 8401, allocatedQty: 10, shippingInspectionRequired: true },
        { itemId: 1, uomId: 8402, allocatedQty: 2, shippingInspectionRequired: true },
      ],
      new Set([1]),
      labelOf,
      uomCodeOf,
    );

    expect(rows.map((row) => row.allocatedQty)).toEqual(['10 EA', '2 BOX']);
  });

  it('생략될 품목이 없으면 빈 목록 — 확인 창을 띄우지 않는다', () => {
    expect(
      skippedItemRowsOf(
        [{ itemId: 1, uomId: 8401, allocatedQty: 10, shippingInspectionRequired: true }],
        new Set(),
        labelOf,
        uomCodeOf,
      ),
    ).toEqual([]);
  });
});
