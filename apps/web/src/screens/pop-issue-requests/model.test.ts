import { describe, expect, it } from 'vitest';

import { requestItemsOf, requestPlacesOf, type PickingOrderDetail } from './model';

const line = (overrides: Record<string, unknown>) => ({
  pickingLineId: 1,
  itemId: 701,
  itemCode: 'SYN-A',
  itemName: '합성 품목 A',
  itemSpec: 'M4×10',
  locationCode: 'SYN-R1',
  lotNo: 'SYN-LOT-1',
  plannedQty: 100,
  pickedQty: 0,
  uomId: 5,
  ...overrides,
});

const detail = (overrides: Record<string, unknown>): PickingOrderDetail =>
  ({ pickingOrder: {}, lines: [], ...overrides }) as unknown as PickingOrderDetail;

describe('출고 요청 품목과 위치', () => {
  it('품목 값이 없는 지시서는 LOT 줄을 품목별로 더한다', () => {
    const items = requestItemsOf(
      detail({
        lines: [
          line({ pickedQty: 100 }),
          line({ pickingLineId: 2, plannedQty: 50, pickedQty: 10 }),
        ],
      }),
    );

    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      itemSpec: 'M4×10',
      requestedQty: 150,
      pickedQty: 110,
      remainingQty: 40,
    });
  });

  it('더 집은 품목의 남은 수량은 0 이고, 집을 LOT 이 없는 품목을 표시한다', () => {
    const base = { itemCode: 'A', itemName: 'A', itemSpec: 'M5', uomCode: 'EA', locations: [] };
    const items = requestItemsOf(
      detail({
        items: [
          {
            ...base,
            itemId: 1,
            requestedQty: 10,
            pickedQty: 15,
            remainingQty: -5,
            noLotLeft: false,
          },
          { ...base, itemId: 2, requestedQty: 10, pickedQty: 0, remainingQty: 10, noLotLeft: true },
        ],
      }),
    );

    expect(items[0]?.itemSpec).toBe('M5');
    expect(items.map((item) => [item.remainingQty, item.hasNoStock])).toEqual([
      [0, false],
      [10, true],
    ]);
  });

  it('집을 수 없는 추천 LOT 은 빼고, LOT 줄이 없는 품목은 위치 안내로 채운다', () => {
    const places = requestPlacesOf(
      detail({
        lines: [
          line({}),
          line({ pickingLineId: 2, pickable: false }),
          line({ pickingLineId: 3, pickable: false, pickedQty: 5 }),
        ],
        items: [
          {
            itemId: 701,
            itemCode: 'SYN-A',
            locations: [{ locationId: 1, locationCode: 'X', qty: 1 }],
          },
          {
            itemId: 702,
            itemCode: 'SYN-B',
            locations: [{ locationId: 9, locationCode: 'SYN-R9', qty: 30 }],
          },
        ],
      }),
    );

    expect(places.map((place) => place.key)).toEqual(['line-1', 'line-3', 'guide-702-9']);
    expect(places[2]).toMatchObject({ locationCode: 'SYN-R9', plannedQty: 30, lotNo: null });
  });
});
