import { describe, expect, it } from 'vitest';

import { warehouseLocalName } from './warehouse-name';

describe('warehouseLocalName', () => {
  it.each([
    ['합성 창고_Kho mẫu', '합성 창고'],
    ['합성 창고', '합성 창고'],
    ['합성_창고', '합성_창고'],
    ['KHO_A', 'KHO_A'],
    ['합성 창고_Kho mẫu_2', '합성 창고_Kho mẫu_2'],
  ])('%s → %s', (name, expected) => {
    expect(warehouseLocalName(name)).toBe(expected);
  });
});
