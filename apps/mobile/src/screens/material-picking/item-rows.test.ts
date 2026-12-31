import { describe, expect, it } from 'vitest';

import { itemRowsOf } from './item-rows';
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

  it('남은 품목은 재고위치 순서로, 위치가 없는 품목은 그 뒤에 둔다', () => {
    const at = (id: number, locationCode: string | null) =>
      line(id, {
        itemId: id,
        locationCode,
        locationId: locationCode === null ? null : 20 + id,
      } as Partial<PickingLine>);
    const rows = itemRowsOf(
      [at(1, null), at(2, 'Z01-R10-L1'), at(3, 'Z01-R2-L3'), at(4, 'Z01-R2-L1')],
      [],
    );

    expect(rows.map((row) => row.target.itemId)).toEqual([4, 3, 2, 1]);
  });

  it('내가 피킹하다 만 품목을 맨 위에 올리고, 더 집을 수 없는 보류 품목은 올리지 않는다', () => {
    const at = (id: number, locationCode: string, overrides: Partial<PickingLine> = {}) =>
      line(id, { itemId: id, locationCode, ...overrides } as Partial<PickingLine>);
    const rows = itemRowsOf(
      [
        at(1, 'Z01-R1-L1'),
        at(2, 'Z01-R2-L1', { pickedQty: 100 }),
        at(3, 'Z01-R3-L1', { pickedQty: 10, held: true }),
        at(4, 'Z01-R9-L1', { pickedQty: 10 }),
        at(5, 'Z01-R8-L1'),
      ],
      [{ pickingLineId: 5, pickedQty: 40 }],
      new Set(['4:9', '3:9', '2:9']),
    );

    expect(rows.map((row) => row.target.itemId)).toEqual([5, 4, 1, 3, 2]);
  });

  it('다른 작업자가 피킹하다 만 품목은 재고위치 순서 그대로 둔다', () => {
    const rows = itemRowsOf(
      [
        line(1, { itemId: 1, locationCode: 'Z01-R1-L1' }),
        line(2, { itemId: 2, locationCode: 'Z01-R2-L1', pickedQty: 10 }),
        line(3, { itemId: 3, locationCode: 'Z01-R3-L1', pickedQty: 10 }),
      ],
      [],
      new Set(['3:9']),
    );

    expect(rows.map((row) => row.target.itemId)).toEqual([3, 1, 2]);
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
});
