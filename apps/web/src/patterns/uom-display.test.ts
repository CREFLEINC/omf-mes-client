import { describe, expect, it } from 'vitest';

import { displayUom } from './uom-display';

describe('displayUom', () => {
  it('소문자로 적고 제곱 · 세제곱은 위 첨자로', () => {
    expect(displayUom('MM')).toBe('mm');
    expect(displayUom('EA')).toBe('ea');
    expect(displayUom('M2')).toBe('m²');
    expect(displayUom('MM3')).toBe('mm³');
  });
});
