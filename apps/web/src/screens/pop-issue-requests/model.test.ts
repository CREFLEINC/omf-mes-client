import { describe, expect, it } from 'vitest';

import {
  findItems,
  itemReceiptStateOf,
  packTextOf,
  requestItemsOf,
  type PickingOrderDetail,
} from './model';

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

  const placesOf = (value: PickingOrderDetail) =>
    requestItemsOf(value).map((item) =>
      item.places.map((place) => [place.locationCode, place.qty, place.isHeld]),
    );
  const item = (itemId: number, overrides: object = {}) => ({
    itemId,
    itemCode: `SYN-${String(itemId)}`,
    itemName: '합성 품목',
    itemSpec: null,
    uomCode: 'EA',
    requestedQty: 10,
    pickedQty: 0,
    remainingQty: 10,
    noLotLeft: false,
    locations: [],
    ...overrides,
  });

  it('이미 피킹한 LOT 이 있어도 남은 수량의 위치 안내를 보이고, 다 피킹하면 비운다', () => {
    const locations = [{ locationId: 2, locationCode: 'SYN-R2', qty: 125 }];
    const lines = [line({ plannedQty: 100, pickedQty: 100 })];

    expect(placesOf(detail({ lines, items: [item(701, { locations })] }))).toEqual([
      [['SYN-R2', 125, false]],
    ]);
    expect(placesOf(detail({ lines, items: [item(701, { locations, remainingQty: 0 })] }))).toEqual(
      [[]],
    );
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
      items: [item(701)],
    });

    expect(placesOf(value)).toEqual([
      [
        ['SYN-R1', 110, false],
        ['SYN-R1', 30, true],
      ],
    ]);
  });

  it.each([
    [8400, 400, 3600, '2 BOX + 3 BAG'],
    [1200, 200, 3200, '6 BAG'],
    [210, 10, 10, '21 BOX'],
    [1015, 500, 1500, '2 BAG + 15 EA'],
    [7.5, 2.5, 25, '3 BAG'],
    [0.3, 0.1, 1, '3 BAG'],
    [300, 100, 250, '3 BAG'],
    [250, null, 100, '2 BOX + 50 EA'],
    [0, 100, 200, null],
    [300, null, null, null],
  ])('남은 %s 을 봉지 %s, 박스 %s 로 나눈다', (qty, packageQty, boxQty, expected) => {
    expect(packTextOf(qty, { packageQty, packageUomCode: 'BAG', boxQty, uomCode: 'EA' })).toBe(
      expected,
    );
  });

  it('포장 수량이 없거나 0 이면 비운다', () => {
    const [none, zero, filled] = requestItemsOf(
      detail({
        items: [
          item(701),
          item(702, { packageQty: 0, boxQty: 0 }),
          item(703, { packageQty: 50, packageUomCode: 'ROLL', boxQty: 200 }),
        ],
      }),
    );

    expect([none?.packageQty, none?.boxQty]).toEqual([null, null]);
    expect([zero?.packageQty, zero?.boxQty]).toEqual([null, null]);
    expect(filled).toMatchObject({ packageQty: 50, packageUomCode: 'ROLL', boxQty: 200 });
  });

  it('품목코드, 품목명, 규격으로 찾고 대소문자를 가리지 않는다', () => {
    const items = requestItemsOf(
      detail({
        items: [
          item(701, { itemName: 'Resin PC' }),
          item(702, { itemSpec: 'HF380-9001' }),
          item(703),
        ],
      }),
    );
    const found = (query: string) => findItems(items, query).map((each) => each.itemId);

    expect(found(' resin ')).toEqual([701]);
    expect(found('hf380')).toEqual([702]);
    expect(found('syn-703')).toEqual([703]);
    expect(found('')).toEqual([701, 702, 703]);
  });

  it.each([
    [null, null, null, 0, true, null],
    [0, 0, 0, 10, false, null],
    [10, 0, 10, 0, true, 'IN_TRANSIT'],
    [10, 4, 6, 0, true, 'PARTIAL'],
    [4, 4, 0, 6, false, 'PARTIAL'],
    [4, 4, 0, 6, true, 'RECEIVED'],
    [10, 0, 0, 0, true, 'RECEIVED'],
  ])(
    '보낸 %s, 받은 %s, 안 받은 %s, 남은 %s 의 수령 상태를 정한다',
    (issuedQty, receivedQty, inTransitQty, remainingQty, isDone, expected) => {
      const [row] = requestItemsOf(
        detail({ items: [item(701, { issuedQty, receivedQty, inTransitQty, remainingQty })] }),
      );

      expect(row && itemReceiptStateOf(row, isDone)).toBe(expected);
    },
  );
});
