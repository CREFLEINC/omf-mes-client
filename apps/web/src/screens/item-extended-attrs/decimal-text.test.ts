import { describe, expect, it } from 'vitest';

import { toDecimalText } from './decimal-text';

describe('toDecimalText', () => {
  it('지수 표기가 아니면 그대로 둔다', () => {
    expect(toDecimalText(2.5)).toBe('2.5');
    expect(toDecimalText(0.00012345)).toBe('0.00012345');
    expect(toDecimalText(0)).toBe('0');
    expect(toDecimalText(1)).toBe('1');
  });

  it('아주 작은 수를 십진으로 편다', () => {
    expect(String(1e-8)).toBe('1e-8');
    expect(toDecimalText(1e-8)).toBe('0.00000001');
  });

  it('소수부가 있는 아주 작은 수도 편다', () => {
    expect(toDecimalText(1.2345e-7)).toBe('0.00000012345');
  });

  it('아주 큰 수를 십진으로 편다', () => {
    expect(String(1e21)).toBe('1e+21');
    expect(toDecimalText(1e21)).toBe('1000000000000000000000');
    expect(toDecimalText(1.5e21)).toBe('1500000000000000000000');
  });

  it('음수의 부호를 지킨다', () => {
    expect(toDecimalText(-1e-8)).toBe('-0.00000001');
    expect(toDecimalText(-1.5e21)).toBe('-1500000000000000000000');
  });

  it('편 표기를 다시 읽으면 같은 값이다', () => {
    const values = [1e-8, 1.2345e-7, 1e21, 1.5e21, -1e-8, 2.5, 0.00012345, 0, 1];

    for (const value of values) {
      expect(Number(toDecimalText(value))).toBe(value);
    }
  });

  it('수가 아니면 그대로 낸다', () => {
    expect(toDecimalText(Number.NaN)).toBe('NaN');
    expect(toDecimalText(Number.POSITIVE_INFINITY)).toBe('Infinity');
  });
});
