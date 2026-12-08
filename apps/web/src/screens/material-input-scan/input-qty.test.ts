import { describe, expect, it } from 'vitest';

import { exceedsDecimalScale, qtyText } from './input-qty';

describe('input-qty — 단위 소수 자릿수(omf-all-around#466)', () => {
  it('자릿수를 넘을 때만 참이다', () => {
    expect(exceedsDecimalScale('32.402', 3)).toBe(false);
    expect(exceedsDecimalScale('32.4021', 3)).toBe(true);
    expect(exceedsDecimalScale('12', 0)).toBe(false);
    expect(exceedsDecimalScale('1.5', 0)).toBe(true);
    expect(exceedsDecimalScale('', 0)).toBe(false);
  });

  it('남은 양의 부동소수 찌꺼기를 걷는다', () => {
    expect(qtyText(10 - 3.3 - 3.3)).toBe('3.4');
    expect(qtyText(98.666)).toBe('98.666');
    expect(qtyText(60)).toBe('60');
  });
});
