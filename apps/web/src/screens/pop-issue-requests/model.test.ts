import { describe, expect, it } from 'vitest';

import { requestItemsOf, requestPlacesOf, type PickingOrderDetail } from './model';

const line = (overrides: Record<string, unknown>) => ({
  pickingLineId: 1,
  itemId: 701,
  itemCode: 'SYN-A',
  itemName: '합성 품목 A',
  itemSpec: 'M4×10',
  locationId: 1,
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

  const places = (value: PickingOrderDetail, itemId: number, remainingQty = 10) =>
    requestPlacesOf(value, { itemId, remainingQty }).map((place) => [
      place.locationCode,
      place.qty,
      place.isHeld,
    ]);

  it('이미 피킹한 LOT 이 있어도 남은 수량의 위치 안내를 보인다', () => {
    const value = detail({
      lines: [line({ plannedQty: 100, pickedQty: 100 })],
      items: [{ itemId: 701, locations: [{ locationId: 2, locationCode: 'SYN-R2', qty: 125 }] }],
    });

    expect(places(value, 701)).toEqual([['SYN-R2', 125, false]]);
    expect(places(value, 701, 0)).toEqual([]);
  });

  it('위치 안내가 없으면 LOT 이 배정된 줄의 남은 수량을 위치별로 더한다', () => {
    const value = detail({
      lines: [
        line({ pickedQty: 40 }),
        line({ pickingLineId: 2, plannedQty: 50 }),
        line({ pickingLineId: 3, plannedQty: 30, held: true }),
        line({ pickingLineId: 4, pickable: false }),
        line({ pickingLineId: 5, locationId: 2, locationCode: 'SYN-R2', pickedQty: 100 }),
        line({ pickingLineId: 6, itemId: 702 }),
      ],
      items: [{ itemId: 701, locations: [] }],
    });

    expect(places(value, 701)).toEqual([
      ['SYN-R1', 110, false],
      ['SYN-R1', 30, true],
    ]);
  });
});
