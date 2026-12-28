import { describe, expect, it } from 'vitest';

import { matchingItemsOf } from './matching-items';

describe('품목 검색', () => {
  it('품목코드나 품목명 일부로 찾고, 검색어가 비면 전부 보인다', () => {
    const items = [
      { id: 1, itemCode: 'SYN-1', itemName: '합성 캡' },
      { id: 2, itemCode: 'SYN-2', itemName: '합성 핀' },
    ];
    const found = (term: string) => matchingItemsOf(items, term).map((item) => item.id);

    expect(found(' syn-2 ')).toEqual([2]);
    expect(found('캡')).toEqual([1]);
    expect(found('없음')).toEqual([]);
    expect(found(' ')).toEqual([1, 2]);
  });
});
