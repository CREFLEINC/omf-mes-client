import { describe, expect, it } from 'vitest';

import type { Bag } from './bags';
import { cartLoadsOf, cartPartsOf, cartsFilledBy, overloadedCartsOf } from './cart';
import { itemRowsOf } from './item-rows';
import type { PickTarget, PickingLine } from './picking';

const target = (overrides: Partial<PickTarget> = {}): PickTarget => ({
  pickingLineId: -31,
  itemId: 31,
  itemCode: 'DOOR',
  plannedQty: 336,
  pickedQty: 0,
  lotId: null,
  locationId: null,
  uomId: null,
  cartLoadQty: 24,
  ...overrides,
});

const line = (overrides: Partial<PickingLine>): PickingLine =>
  ({
    pickingLineId: 1,
    itemId: 31,
    uomId: 9,
    lotId: 4,
    pickedQty: 0,
    issuedQty: 0,
    ...overrides,
  }) as PickingLine;

const cartsOf = (
  item: Partial<PickTarget>,
  lines: PickingLine[] = [],
  queuedTotal: number | null = null,
) =>
  cartLoadsOf(
    itemRowsOf(
      [target(item)],
      queuedTotal === null ? [] : [{ pickingLineId: -31, pickedQty: queuedTotal }],
    ),
    lines,
    new Map(lines.map((each) => [each.pickingLineId, each.issuedQty ?? 0])),
  );

describe('cartLoadsOf', () => {
  it('대차 적재 수량이 없으면 대차로 보지 않는다', () => {
    expect(cartsOf({ cartLoadQty: null })).toEqual([]);
  });

  it('두 대를 출고한 뒤에는 3번째 대차를 빈 채로 시작한다', () => {
    expect(cartsOf({ pickedQty: 48 }, [line({ pickedQty: 48, issuedQty: 48 })])).toMatchObject([
      { loaded: 0, capacity: 24, room: 24, order: { number: 3, total: 14 }, remainingCarts: 12 },
    ]);
  });

  it('여러 LOT에서 실은 수량을 합쳐 남은 자리를 센다', () => {
    const lines = [
      line({ pickingLineId: 1, pickedQty: 30, issuedQty: 24 }),
      line({ pickingLineId: 2, lotId: 5, pickedQty: 10 }),
    ];
    expect(cartsOf({ pickedQty: 40 }, lines)).toMatchObject([{ loaded: 16, room: 8 }]);
  });

  it('한 대분을 다 채우면 출고하기 전에도 다음 대차를 빈 채로 시작한다', () => {
    expect(cartsOf({ pickedQty: 24 }, [line({ pickedQty: 24 })])).toMatchObject([
      { loaded: 0, capacity: 24, room: 24, order: { number: 2, total: 14 } },
    ]);
  });

  it('전송 대기 피킹도 실은 수량에 넣는다', () => {
    expect(cartsOf({ pickedQty: 0 }, [], 10)).toMatchObject([{ loaded: 10, room: 14 }]);
  });

  it('마지막 대차는 요청에 남은 수량까지만 싣는다', () => {
    expect(
      cartsOf({ plannedQty: 42, pickedQty: 24 }, [line({ pickedQty: 24, issuedQty: 24 })]),
    ).toMatchObject([
      { capacity: 18, room: 18, order: { number: 2, total: 2 }, remainingCarts: 1 },
    ]);
  });

  it('한 대분이 안 되게 출고한 적이 있으면 몇 번째인지 세지 않는다', () => {
    expect(cartsOf({ pickedQty: 30 }, [line({ pickedQty: 30, issuedQty: 30 })])).toMatchObject([
      { order: null, room: 24 },
    ]);
  });
});

describe('cartsFilledBy', () => {
  it.each([
    [{ pickedQty: 10 }, 13, 0],
    [{ pickedQty: 10 }, 14, 1],
    [{ pickedQty: 10 }, 38, 2],
    [{ pickedQty: 10 }, 40, 2],
    [{ plannedQty: 42, pickedQty: 0 }, 42, 2],
  ])('%o 에서 %i 를 더 피킹하면 %i 대를 채운다', (item, qty, filled) => {
    const [cart] = cartsOf(item, [line({ pickedQty: item.pickedQty })]);
    expect(cartsFilledBy(cart!, qty)).toBe(filled);
  });
});

describe('cartPartsOf', () => {
  it.each([
    [7, 11, [7, 4]],
    [7, 7, [7]],
    [18, 11, [11]],
    [24, 72, [24, 48]],
  ])('자리 %i 에 %i 를 실으면 %o 로 나눈다', (room, qty, parts) => {
    expect(cartPartsOf({ room }, qty)).toEqual(parts);
  });
});

describe('overloadedCartsOf', () => {
  const carts = cartsOf({ pickedQty: 48 }, [line({ pickedQty: 48 })]);

  it('스캔한 소포장이 한 대분을 넘는 품목만 고른다', () => {
    const bag = (qty: number) => ({ line: line({}), qty }) as Bag;
    expect(overloadedCartsOf(carts, [bag(12), bag(12)])).toEqual([]);
    expect(overloadedCartsOf(carts, [bag(12), bag(24)])).toMatchObject([{ qty: 36 }]);
  });
});
