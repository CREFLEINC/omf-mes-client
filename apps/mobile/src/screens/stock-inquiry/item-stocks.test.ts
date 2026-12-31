import { describe, expect, it } from 'vitest';

import { itemStocksOf, matchesStock, placeGroupsOf } from './item-stocks';
import type { Balance } from './queries';

const row = (over: Partial<Balance>): Balance =>
  ({
    groupBy: 'LOCATION',
    itemId: 1,
    itemCode: 'A-1',
    ownershipTypeCode: 'OWNED',
    onHandQty: 0,
    inTransitQty: 0,
    uomId: 7,
    ...over,
  }) as Balance;

describe('itemStocksOf', () => {
  it('같은 위치의 LOT 은 한 행으로 더하고 위치 차례로 늘어놓는다', () => {
    const [stock] = itemStocksOf(
      [row({ onHandQty: 60 })],
      [
        row({ locationId: 10, locationCode: 'R-10', lotId: 1, onHandQty: 10 }),
        row({ locationId: 2, locationCode: 'R-2', lotId: 2, onHandQty: 20.1 }),
        row({ locationId: 2, locationCode: 'R-2', lotId: 3, onHandQty: 29.9 }),
      ],
    );

    expect(stock?.places.map((each) => [each.place.locationCode, each.onHandQty])).toEqual([
      ['R-2', 50],
      ['R-10', 10],
    ]);
  });

  it('이동 중만 있는 위치는 행으로 만들지 않는다', () => {
    const [stock] = itemStocksOf(
      [row({ inTransitQty: 5 })],
      [row({ locationId: 1, locationCode: 'R-1', inTransitQty: 5 })],
    );

    expect(stock?.places).toEqual([]);
  });

  it('소유가 다른 재고는 섞지 않는다', () => {
    const stocks = itemStocksOf(
      [row({ onHandQty: 1 }), row({ ownershipTypeCode: 'CUSTOMER', onHandQty: 2 })],
      [
        row({ locationId: 1, onHandQty: 1 }),
        row({ locationId: 1, ownershipTypeCode: 'CUSTOMER', onHandQty: 2 }),
      ],
    );

    expect(stocks.map((stock) => stock.places[0]?.onHandQty)).toEqual([1, 2]);
  });
});

describe('matchesStock', () => {
  const [stock] = itemStocksOf(
    [row({ itemName: 'Pin Pipe', onHandQty: 1 })],
    [row({ locationId: 1, locationCode: 'WH-R-1', locationAliasName: 'A1.1', onHandQty: 1 })],
  );

  it.each([
    ['', true],
    [' a-1 ', true],
    ['pipe', true],
    ['a1.1', true],
    ['WH-R-1', false],
    ['B2.1', false],
  ])('%j 로 찾으면 %s', (query, expected) => {
    expect(stock !== undefined && matchesStock(stock, query)).toBe(expected);
  });
});

describe('placeGroupsOf', () => {
  it('위치마다 LOT 을 묶고 수량을 더한다', () => {
    const groups = placeGroupsOf([
      row({ locationId: 1, lotId: 1, onHandQty: 0.1 }),
      row({ locationId: 1, lotId: 2, onHandQty: 0.2 }),
      row({ locationId: 2, lotId: 1, onHandQty: 5 }),
    ]);

    expect(groups.map((group) => [group.rows.length, group.onHandQty])).toEqual([
      [2, 0.3],
      [1, 5],
    ]);
  });
});
