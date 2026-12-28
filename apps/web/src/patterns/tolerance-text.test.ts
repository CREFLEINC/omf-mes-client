import { describe, expect, it } from 'vitest';

import { toleranceText } from './tolerance-text';

describe('toleranceText', () => {
  it.each([
    [6, 6.01, 6.05, '6 +0.05/+0.01'],
    [9, 8.95, 8.99, '9 -0.01/-0.05'],
    [38, 37.6, 38.2, '38 +0.2/-0.4'],
    [1.5, 1.4, 1.5, '1.5 +0/-0.1'],
    [5, 5, 5.1, '5 +0.1/-0'],
    [29.7, 29.55, 29.85, '29.7 ±0.15'],
  ])('기준값 %d, 범위 %d ~ %d', (target, lower, upper, text) => {
    expect(toleranceText(target, lower, upper)).toBe(text);
  });
});
