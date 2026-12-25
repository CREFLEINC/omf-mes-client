import { describe, expect, it } from 'vitest';

import { bracketPartsOf, locationItemsOf } from './location-items';
import type { Balance } from './queries';

const row = (over: Partial<Balance>): Balance =>
  ({
    itemId: 1,
    itemCode: 'A-1',
    itemName: '커넥터',
    uomId: 7,
    lotId: 10,
    locationId: 5,
    onHandQty: 1,
    ...over,
  }) as Balance;

describe('위치의 품목별 재고', () => {
  it('품목마다 LOT 수와 총 수량을 더하고 품목코드 차례로 놓는다', () => {
    const items = locationItemsOf([
      row({ itemId: 3, itemCode: 'A-10', lotId: 30, onHandQty: 5 }),
      row({ itemId: 2, itemCode: 'A-2', lotId: 20, onHandQty: 0.1 }),
      row({ itemId: 2, itemCode: 'A-2', lotId: 21, onHandQty: 0.2 }),
    ]);

    expect(
      items.map(({ itemCode, lotCount, onHandQty }) => [itemCode, lotCount, onHandQty]),
    ).toEqual([
      ['A-2', 2, 0.3],
      ['A-10', 1, 5],
    ]);
  });

  it('여러 위치에 나뉜 같은 LOT 은 하나로 세고, 재고는 모두 더한다', () => {
    const [item] = locationItemsOf([
      row({ lotId: 10, locationId: 5, onHandQty: 3 }),
      row({ lotId: 10, locationId: 6, onHandQty: 4 }),
    ]);

    expect([item?.lotCount, item?.onHandQty, item?.rows.length]).toEqual([1, 7, 2]);
  });

  it('수량이 0 인 재고는 빼고, LOT 이 없는 재고는 LOT 으로 세지 않는다', () => {
    expect(locationItemsOf([row({ onHandQty: 0 })])).toEqual([]);
    expect(locationItemsOf([row({ lotId: null, onHandQty: 8 })])).toMatchObject([
      { lotCount: 0, onHandQty: 8 },
    ]);
  });
});

describe('품목명의 괄호', () => {
  it('괄호 부분을 앞 글자와 나누고, 글자는 하나도 빼지 않는다', () => {
    expect(bracketPartsOf('PIN PIPE 【 40100-018BK0 】')).toEqual([
      'PIN PIPE ',
      '【 40100-018BK0 】',
    ]);
    expect(bracketPartsOf('GEAR PULLEY:FEED')).toEqual(['GEAR PULLEY:FEED']);
    expect(bracketPartsOf('')).toEqual([]);
  });
});
