import { describe, expect, it } from 'vitest';

import { cartLoadText, roundedDetailOf, roundedRequestOf } from './cart-load';

describe('대차 대수', () => {
  it.each<[number, number | null, string | null]>([
    [336, 24, '24 EA씩 14대'],
    [330, 24, '24 EA씩 13대 + 18 EA'],
    [10, 24, '10 EA'],
    [336, null, null],
    [0, 24, null],
  ])('요청 %s, 대차 %s', (qty, cart, text) => {
    expect(cartLoadText(qty, cart, 'EA')).toBe(text);
  });

  it('대차로 올린 줄은 소포장 값이 없어도 안내한다', () => {
    const line = {
      requestedQty: 336,
      requiredQty: 321,
      packageQty: null,
      cartLoadQty: 24,
      uom: 'EA',
    };

    expect(roundedDetailOf(line)).toBe('필요 321 EA → 요청 336 EA (대차 24 EA씩 14대)');
    expect(roundedRequestOf('A-01', line)).toBe(
      'A-01: 요청 336 EA, 대차 24 EA씩 14대(필요 321 EA)',
    );
  });

  it('소포장으로 올린 줄은 소포장으로 안내하고, 올림이 없으면 안내가 없다', () => {
    const line = { requestedQty: 75, requiredQty: 60, packageQty: 25, uom: 'KG' };

    expect(roundedDetailOf(line)).toBe('필요 60 KG → 요청 75 KG (소포장 단위 25 KG에 맞춤)');
    expect(roundedDetailOf({ ...line, requiredQty: null, packageQty: null })).toBeNull();
  });
});
