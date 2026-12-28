import { describe, expect, it } from 'vitest';

import { materialShortageOf, shortageDay, shortagesFirst } from './material-shortage';

describe('생산에 부족한 자재', () => {
  it('부족한 양이 있을 때만 부족으로 보고, 값을 주지 않는 서버에서는 부족이 없다', () => {
    expect(materialShortageOf({ shortageQty: 30, shortageDate: '2026-12-26' })).toEqual({
      qty: 30,
      date: '2026-12-26',
    });
    expect(materialShortageOf({ shortageQty: 0, shortageDate: null })).toBeNull();
    expect(materialShortageOf({})).toBeNull();
  });

  it('필요일이 이른 부족 자재부터 놓고 나머지는 받은 순서를 지킨다', () => {
    const rows = [
      { id: 'a' },
      { id: 'b', shortageQty: 10, shortageDate: '2027-01-02' },
      { id: 'c', shortageQty: 0, shortageDate: null },
      { id: 'd', shortageQty: 5, shortageDate: null },
      { id: 'e', shortageQty: 1, shortageDate: '2026-12-26' },
      { id: 'f', shortageQty: 9, shortageDate: '2026-12-26' },
    ];

    expect(shortagesFirst(rows, materialShortageOf).map((row) => row.id)).toEqual([
      'e',
      'f',
      'b',
      'd',
      'a',
      'c',
    ]);
  });

  it('필요일은 월과 일만 보이고 없으면 비운다', () => {
    expect(shortageDay({ qty: 1, date: '2026-12-26' })).toBe('12-26');
    expect(shortageDay({ qty: 1, date: null })).toBe('');
  });
});
