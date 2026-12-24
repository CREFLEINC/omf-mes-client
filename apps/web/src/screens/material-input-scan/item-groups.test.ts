import { describe, expect, it } from 'vitest';

import { sumByUnit } from './item-groups';

describe('sumByUnit', () => {
  it('같은 단위면 더한다', () => {
    expect(
      sumByUnit([
        { qty: 0.1, uom: 'KG' },
        { qty: 0.2, uom: 'KG' },
      ]),
    ).toEqual({ kind: 'sum', qty: 0.3, uom: 'KG' });
  });

  it('단위가 섞이면 mixed', () => {
    expect(
      sumByUnit([
        { qty: 1, uom: 'KG' },
        { qty: 1, uom: 'EA' },
      ]),
    ).toEqual({ kind: 'mixed' });
  });

  it('수량을 모르면 none', () => {
    expect(sumByUnit([{ qty: null, uom: 'KG' }])).toEqual({ kind: 'none' });
  });
});
