import { describe, expect, it } from 'vitest';

import { locationIdsUnder } from './location-tree';

const place = (locationId: number, parentLocationId: number | null) => ({
  locationId,
  parentLocationId,
});

describe('locationIdsUnder', () => {
  it('자신과 모든 단계의 하위 위치를 모으고 옆 위치는 넣지 않는다', () => {
    const places = [
      place(1, null),
      place(2, 1),
      place(3, 2),
      place(4, 2),
      place(5, null),
      place(6, 5),
    ];

    expect([...locationIdsUnder(1, places)].sort()).toEqual([1, 2, 3, 4]);
    expect([...locationIdsUnder(2, places)].sort()).toEqual([2, 3, 4]);
    expect([...locationIdsUnder(6, places)]).toEqual([6]);
  });
});
