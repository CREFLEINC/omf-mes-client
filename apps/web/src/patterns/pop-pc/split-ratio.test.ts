import { describe, expect, it } from 'vitest';

import { clampRatio, parseRatio } from './split-ratio';

describe('목록 사이 크기 조절', () => {
  it('두 쪽 모두 최소 크기 아래로 줄지 않는다', () => {
    expect(clampRatio(500, 1000, 'x')).toBe(0.5);
    expect(clampRatio(-50, 1000, 'x')).toBe(0.24);
    expect(clampRatio(2000, 1000, 'x')).toBe(0.76);
    expect(clampRatio(0, 1000, 'y')).toBe(0.11);
    expect(clampRatio(10, 300, 'x')).toBe(0.5);
  });

  it('저장된 값이 없거나 잘못되면 기본 크기를 쓴다', () => {
    expect(parseRatio('0.35')).toBe(0.35);
    expect([null, '', 'abc', '0', '1', '-0.2'].map(parseRatio)).toEqual(Array(6).fill(null));
  });
});
