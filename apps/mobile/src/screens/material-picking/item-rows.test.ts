import { describe, expect, it } from 'vitest';

import { itemAmountsOf, itemRowsOf } from './item-rows';
import type { PickingLine } from './picking';

const line = (id: number, overrides: Partial<PickingLine> = {}): PickingLine => ({
  pickingLineId: id,
  pickingOrderId: 7,
  lineNo: id,
  itemId: 31,
  lotId: id,
  locationId: 20 + id,
  plannedQty: 100,
  pickedQty: 0,
  uomId: 9,
  statusCode: 'ASSIGNED',
  recommended: true,
  pickedLots: [],
  lotRemainingQty: 0,
  ...overrides,
});

describe('itemRowsOf', () => {
  it('같은 품목의 줄을 합치고 남은 줄의 위치만 앞에서부터 보인다', () => {
    const [row] = itemRowsOf(
      [line(1, { pickedQty: 100 }), line(2, { plannedQty: 150, pickedQty: 50 }), line(3)],
      [],
    );
    expect(row).toMatchObject({
      state: 'open',
      planned: 350,
      picked: 150,
      remaining: 200,
      locationIds: [22, 23],
    });
    expect(row!.target.pickingLineId).toBe(2);
  });

  it('단위가 다르면 합치지 않는다', () => {
    expect(itemRowsOf([line(1), line(2, { uomId: 10 })], [])).toHaveLength(2);
  });

  it('다 피킹한 품목만 아래로 내리고 나머지 순서는 지킨다', () => {
    const rows = itemRowsOf(
      [line(1, { itemId: 1, pickedQty: 100 }), line(2, { itemId: 2 }), line(3, { itemId: 3 })],
      [{ pickingLineId: 2, pickedQty: 40 }],
    );
    expect(rows.map((row) => [row.target.itemId, row.state, row.remaining])).toEqual([
      [2, 'open', 60],
      [3, 'open', 100],
      [1, 'done', 0],
    ]);
  });

  it('남은 줄이 모두 보류일 때만 보류이고, 아니면 보류가 아닌 줄을 고른다', () => {
    expect(itemRowsOf([line(1, { held: true }), line(2)], [])[0]).toMatchObject({
      state: 'open',
      target: { pickingLineId: 2 },
    });
    expect(itemRowsOf([line(1, { held: true }), line(2, { pickedQty: 100 })], [])[0]).toMatchObject(
      { state: 'held', target: { pickingLineId: 1 } },
    );
  });

  it('소포장 단위로 바꿀 때 남은 양은 올림한다', () => {
    const [row] = itemRowsOf([line(1, { plannedQty: 110, pickedQty: 50 })], []);
    expect(itemAmountsOf(row!, { unitName: '봉지', qtyPerPackage: 25 })).toEqual({
      remaining: 3,
      picked: 2,
      planned: 5,
    });
  });
});
