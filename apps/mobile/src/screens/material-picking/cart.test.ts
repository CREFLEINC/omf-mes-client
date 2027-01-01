import { describe, expect, it } from 'vitest';

import { openBagsOf } from './bags';
import {
  cartLoadsOf,
  cartPartsOf,
  cartsFilledBy,
  isOutOfStock,
  issueCartsOf,
  relabelOf,
} from './cart';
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

const pickedOn = (
  pickingCartId: number,
  qty: number,
  cart: Record<string, unknown> = {},
  lotId = pickingCartId,
) =>
  line({
    pickingLineId: lotId,
    pickedQty: qty,
    pickedLots: [
      {
        lotId,
        lotNo: `L${String(lotId)}`,
        qty,
        issuedQty: 0,
        splitFromLot: null,
        locationId: 21,
        cart: {
          pickingCartId,
          cartNo: pickingCartId,
          qty,
          cartLoadQty: 24,
          closed: false,
          printable: true,
          labelPrinted: false,
          ...cart,
        },
      },
    ] as unknown as PickingLine['pickedLots'],
  });
const open = { printable: false };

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
  );

describe('cartLoadsOf', () => {
  it('대차 적재 수량이 없으면 대차로 보지 않는다', () => {
    expect(cartsOf({ cartLoadQty: null })).toEqual([]);
  });

  it('두 대를 채운 뒤에는 3번째 대차를 빈 채로 시작한다', () => {
    expect(cartsOf({ pickedQty: 48 }, [pickedOn(1, 24), pickedOn(2, 24)])).toMatchObject([
      { loaded: 0, capacity: 24, room: 24, order: { number: 3, total: 14 }, remainingCarts: 12 },
    ]);
  });

  it('채우는 중인 대차는 서버가 알려 준 수량으로 남은 자리를 센다', () => {
    const lines = [
      pickedOn(1, 24),
      pickedOn(2, 6, { ...open, qty: 16 }),
      pickedOn(2, 10, { ...open, qty: 16 }, 9),
    ];
    expect(cartsOf({ pickedQty: 40 }, lines)).toMatchObject([
      { loaded: 16, room: 8, order: { number: 2, total: 14 }, open: { pickingCartId: 2 } },
    ]);
  });

  it.each([
    ['마감한', { closed: true }],
    ['라벨을 인쇄한', { closed: true, labelPrinted: true }],
  ])('덜 찬 채 %s 대차에 이어 싣는다', (_, cart) => {
    expect(cartsOf({ pickedQty: 10 }, [pickedOn(1, 10, cart)])).toMatchObject([
      { loaded: 10, room: 14, order: { number: 1, total: 14 }, open: { pickingCartId: 1 } },
    ]);
  });

  it('출고한 대차에는 이어 싣지 않는다', () => {
    const issued = pickedOn(1, 10, { closed: true });
    issued.pickedLots![0]!.issuedQty = 10;

    expect(cartsOf({ pickedQty: 10 }, [issued])).toMatchObject([
      { loaded: 0, room: 24, order: { number: 2, total: 15 }, open: null },
    ]);
  });

  it('덜 찬 대차가 둘이면 많이 실린 것부터 싣고, 한 대로 모일 것으로 대차 수를 센다', () => {
    const lines = [pickedOn(1, 24), pickedOn(2, 6, open), pickedOn(3, 7, open)];

    expect(cartsOf({ plannedQty: 48, pickedQty: 37 }, lines)).toMatchObject([
      { loaded: 7, order: { number: 2, total: 2 }, open: { pickingCartId: 3 } },
    ]);
  });

  it('마감한 대차와 싣던 대차가 함께 있으면 싣던 대차에 이어 싣는다', () => {
    const lines = [pickedOn(1, 10, { closed: true }), pickedOn(2, 3, open)];

    expect(cartsOf({ pickedQty: 13 }, lines)).toMatchObject([
      { loaded: 3, open: { pickingCartId: 2 } },
    ]);
  });

  it('전송 대기 피킹도 실은 수량에 넣고, 보내기 전에는 마감할 대차로 보지 않는다', () => {
    expect(cartsOf({ pickedQty: 10 }, [pickedOn(1, 10, open)], 30)).toMatchObject([
      { loaded: 6, room: 18, order: { number: 2 }, open: null },
    ]);
  });

  it('마지막 대차는 요청에 남은 수량까지만 싣는다', () => {
    expect(cartsOf({ plannedQty: 42, pickedQty: 24 }, [pickedOn(1, 24)])).toMatchObject([
      { capacity: 18, room: 18, order: { number: 2, total: 2 }, remainingCarts: 1 },
    ]);
  });
});

describe('isOutOfStock', () => {
  it.each([
    ['재고가 없고 덜 찼다', { pickedQty: 10, noStockQty: 326 }, true],
    ['재고가 남았다', { pickedQty: 10, noStockQty: 300 }, false],
    ['요청을 다 채웠다', { plannedQty: 10, pickedQty: 10 }, false],
  ])('%s', (_, item, expected) => {
    expect(isOutOfStock(cartsOf(item, [pickedOn(1, 10, open)])[0]!)).toBe(expected);
  });

  it('이미 마감한 대차는 다시 마감하지 않는다', () => {
    const [cart] = cartsOf({ pickedQty: 10, noStockQty: 326 }, [pickedOn(1, 10, { closed: true })]);
    expect(isOutOfStock(cart!)).toBe(false);
  });

  it('실은 자재가 없으면 마감할 대차가 없다', () => {
    expect(isOutOfStock(cartsOf({ noStockQty: 336 })[0]!)).toBe(false);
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
    const [cart] = cartsOf(item, item.pickedQty === 0 ? [] : [pickedOn(1, item.pickedQty, open)]);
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

describe('relabelOf', () => {
  const changed = (newCartNo: number, qty: number) => ({ oldCartNo: 2, newCartNo, qty });

  it.each([
    ['번호가 바뀐 대차를 인쇄할 수 있으면 알린다', [], [changed(4, 24)], [1, 4], [], true],
    ['아직 인쇄할 수 없으면 기억해 둔다', [], [changed(4, 11)], [1], [4], false],
    ['기억해 둔 대차를 인쇄할 수 있게 되면 알린다', [4, 5], [], [1, 4], [5], true],
    ['실은 것이 모두 옮겨 간 대차는 넣지 않는다', [], [changed(4, 0)], [4], [], false],
    ['바뀐 대차가 없으면 알리지 않는다', [], [], [1], [], false],
  ])('%s', (_, waiting, changedCarts, printable, left, due) => {
    expect(relabelOf(waiting, changedCarts, printable)).toEqual({ waiting: left, due });
  });
});

describe('issueCartsOf', () => {
  it('같은 대차의 자재를 묶어 대차 번호 순서로 늘어놓고, 대차에 없는 자재는 뺀다', () => {
    const lines = [
      pickedOn(2, 18, { qty: 18 }, 4),
      pickedOn(1, 11, { qty: 18 }, 5),
      pickedOn(1, 7, { qty: 18 }, 6),
      pickedOn(3, 5, { cartNo: 9 }),
    ];
    lines[3]!.pickedLots![0]!.cart = null;

    expect(
      issueCartsOf(openBagsOf(lines)).map(({ id, number, qty, bags }) => ({
        id,
        number,
        qty,
        lots: bags.map((bag) => bag.lot.lotId),
      })),
    ).toEqual([
      { id: 1, number: 1, qty: 18, lots: [5, 6] },
      { id: 2, number: 2, qty: 18, lots: [4] },
    ]);
  });
});
