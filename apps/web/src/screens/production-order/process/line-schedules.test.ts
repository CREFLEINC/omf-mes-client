import { expect, it } from 'vitest';

import { movedOrder } from './line-schedules';

it('계획을 한 자리 옮긴 전체 순서를 만들고, 끝에서는 그대로 둔다', () => {
  expect(movedOrder([1, 2, 3], 2, -1)).toEqual([2, 1, 3]);
  expect(movedOrder([1, 2, 3], 2, 1)).toEqual([1, 3, 2]);
  expect(movedOrder([1, 2, 3], 1, -1)).toEqual([1, 2, 3]);
  expect(movedOrder([1, 2, 3], 9, 1)).toEqual([1, 2, 3]);
});
