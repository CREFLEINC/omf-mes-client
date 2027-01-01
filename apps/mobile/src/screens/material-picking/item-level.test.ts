import { describe, expect, it } from 'vitest';

import { itemRowsOf } from './item-rows';
import {
  itemTargetsOf,
  pickableRestOf,
  placeNamesOf,
  placesLeftOf,
  queuedItemPicksOf,
  queuedTotalsOf,
  scannedUnitOf,
  steadyUnitOf,
  toItemPickDraft,
} from './item-level';
import { isOfOrder, queuedPicksOf, type PickingItem, type PickingOrder } from './picking';

const item = (itemId: number, overrides: Partial<PickingItem> = {}): PickingItem => ({
  itemId,
  itemCode: `ITEM-${String(itemId)}`,
  itemName: '자재',
  uomCode: 'EA',
  requestedQty: 1200,
  pickedQty: 0,
  remainingQty: 1200,
  plannedIssueQty: 0,
  excessQty: 0,
  fullyPicked: false,
  noLotLeft: false,
  noStockQty: 0,
  locations: [{ locationId: 21, locationCode: 'A2.1', locationAlias: null, qty: 1200 }],
  ...overrides,
});

const order = { pickingOrderId: 7, pickingOrderNo: 'PK-7' } as PickingOrder;
const NOW = new Date('2026-12-26T03:00:00Z');

const draft = (itemId: number, lotNo: string, locationId: number, qty: string) =>
  toItemPickDraft(
    order,
    itemTargetsOf([item(itemId)], [])[0]!,
    lotNo,
    locationId,
    qty,
    'batch',
    NOW,
    '100027',
  );

describe('품목 단위 지시서', () => {
  it('재고 일부만 있는 품목은 한 라인에 남은 수량 전체와 재고 없는 수량을 함께 싣는다', () => {
    const [row] = itemRowsOf(itemTargetsOf([item(31, { noStockQty: 300 })], []), []);

    expect(row).toMatchObject({
      state: 'open',
      remaining: 1200,
      planned: 1200,
      noStock: 300,
      locationIds: [21],
    });
  });

  it('재고 없는 수량은 남은 수량보다 크게 보이지 않는다', () => {
    const targets = itemTargetsOf([item(31, { requestedQty: 100, noStockQty: 60 })], []);

    expect(itemRowsOf(targets, [{ pickingLineId: -31, pickedQty: 70 }])[0]).toMatchObject({
      remaining: 30,
      noStock: 30,
    });
  });

  it('요청도 피킹도 없는 품목은 빼고, 다 피킹한 품목은 완료로 아래에 둔다', () => {
    const rows = itemRowsOf(
      itemTargetsOf(
        [item(1, { requestedQty: 0 }), item(2, { pickedQty: 1200, locations: [] }), item(3)],
        [],
      ),
      [],
    );

    expect(rows.map((row) => [row.target.itemId, row.state])).toEqual([
      [3, 'open'],
      [2, 'done'],
    ]);
  });

  it('이번에 더 피킹하는 수량과 위치를 LOT 번호로 보낸다', () => {
    expect(draft(31, 'LOT-A', 21, '30')).toMatchObject({
      method: 'POST',
      path: '/logistics/picking-orders/7:pick-item',
      pickedItemId: 31,
      body: { lotNo: 'LOT-A', qty: 30, locationId: 21 },
    });
  });

  it('전송 대기 피킹은 같은 요청의 품목마다 더한다', () => {
    const entries = [
      draft(31, 'LOT-A', 21, '30'),
      draft(31, 'LOT-B', 22, '20'),
      draft(32, 'LOT-C', 21, '5'),
    ];
    const picks = queuedItemPicksOf(entries, 7);

    expect(
      queuedTotalsOf(itemTargetsOf([item(31, { pickedQty: 100 }), item(33)], []), picks),
    ).toEqual([{ pickingLineId: -31, pickedQty: 150 }]);
    expect(queuedItemPicksOf(entries, 8)).toEqual([]);
    expect(entries.every((entry) => isOfOrder(entry, 7))).toBe(true);
    expect(queuedPicksOf(entries, 7)).toEqual([]);
  });

  it('전송 대기 피킹만큼 그 위치의 LOT 재고를 빼고, 남지 않은 위치는 뺀다', () => {
    const places = [
      { locationId: 21, locationCode: 'A1.1', locationAlias: null, qty: 30, shortageQty: 0 },
      { locationId: 22, locationCode: 'B2.3', locationAlias: null, qty: 0.3, shortageQty: 0 },
      { locationId: 23, locationCode: 'C1.1', locationAlias: null, qty: 0, shortageQty: 5 },
    ];
    const picks = queuedItemPicksOf(
      [draft(31, 'LOT-A', 21, '30'), draft(31, 'LOT-A', 22, '0.1'), draft(31, 'LOT-B', 22, '0.1')],
      7,
    );

    expect(placesLeftOf(places, picks, 'LOT-A')).toEqual([
      { locationId: 22, locationCode: 'B2.3', locationAlias: null, qty: 0.2, shortageQty: 0 },
      { locationId: 23, locationCode: 'C1.1', locationAlias: null, qty: 0, shortageQty: 5 },
    ]);
  });

  it('재고가 있는데 피킹하지 않은 수량만 확인 대상이다', () => {
    const rows = itemRowsOf(
      itemTargetsOf(
        [
          item(1, { noStockQty: 300 }),
          item(2, { requestedQty: 30, noStockQty: 30, locations: [] }),
          item(3, { pickedQty: 1200 }),
        ],
        [],
      ),
      [],
    );

    expect(pickableRestOf(rows).map(({ row, qty }) => [row.target.itemId, qty])).toEqual([
      [1, 900],
    ]);
  });
});

describe('steadyUnitOf', () => {
  const bag = (qtyPerPackage: number) => ({ unitName: 'BAG', qtyPerPackage });

  it('피킹한 LOT과 상관없이 품목 기준정보의 단위를 쓴다', () => {
    const items = [item(1, { packageQty: 168, packageUomCode: 'BAG' }), item(2)];

    expect(steadyUnitOf(items, 1, bag(18))).toEqual(bag(168));
    expect(
      steadyUnitOf([item(1, { packageQty: null, packageUomCode: null })], 1, bag(18)),
    ).toBeNull();
    expect(steadyUnitOf([item(1, { packageQty: 1, packageUomCode: 'BAG' })], 1, bag(1))).toBeNull();
  });

  it('품목 단위를 주지 않는 응답이면 LOT의 단위를 쓰되 한 개들이는 뺀다', () => {
    expect(steadyUnitOf([], 1, bag(18))).toEqual(bag(18));
    expect(steadyUnitOf([], 1, bag(1))).toBeNull();
  });

  it('스캔한 LOT의 크기가 같을 때만 그 단위로 입력한다', () => {
    expect(scannedUnitOf(bag(400), bag(400))).toEqual(bag(400));
    expect(scannedUnitOf(bag(168), bag(18))).toBeNull();
    expect(scannedUnitOf(null, bag(18))).toBeNull();
  });
});

describe('placeNamesOf', () => {
  it('별칭이 있는 위치만 담고, 별칭이 없는 위치는 이름을 따로 조회하게 남긴다', () => {
    const place = { locationCode: 'A2.1', qty: 1 };
    const names = placeNamesOf(
      itemTargetsOf(
        [
          item(2, {
            locations: [
              { ...place, locationId: 21, locationAlias: 'A-02-1' },
              { ...place, locationId: 22, locationAlias: null },
            ],
          }),
        ],
        [],
      ),
    );

    expect([...names]).toEqual([[21, 'A-02-1']]);
  });
});
