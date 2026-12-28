import { describe, expect, it } from 'vitest';

import { isWarehouseChoice } from './warehouse-choice';

describe('isWarehouseChoice', () => {
  it('사용 중지한 창고는 이미 고른 경우에만 선택지에 남긴다', () => {
    const stopped = { value: '7', isActive: false };

    expect(isWarehouseChoice({ value: '1', isActive: true }, '')).toBe(true);
    expect(isWarehouseChoice(stopped, '')).toBe(false);
    expect(isWarehouseChoice(stopped, '7')).toBe(true);
  });
});
