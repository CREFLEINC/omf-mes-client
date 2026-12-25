import { describe, expect, it } from 'vitest';

import { itemStocksOf } from './item-stocks';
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
