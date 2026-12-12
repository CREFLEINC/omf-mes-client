import { describe, expect, it } from 'vitest';

import { DPI, LABEL_HEIGHT, LABEL_WIDTH, mm } from './geometry';

describe('라벨 자', () => {
  it('203dpi 다 — 현장 라벨 프린터의 해상도', () => {
    expect(DPI).toBe(203);
  });

  it('서식은 80 × 30 mm = 639 × 240 점이다', () => {
    expect([LABEL_WIDTH, LABEL_HEIGHT]).toEqual([639, 240]);
    expect(LABEL_WIDTH).toBe(mm(80));
    expect(LABEL_HEIGHT).toBe(mm(30));
  });

  it('밀리미터를 점으로 옮긴다 — 점은 정수라 반올림한다', () => {
    expect(mm(0)).toBe(0);
    expect(mm(25.4)).toBe(203);
    expect(mm(1.5)).toBe(Math.round((1.5 / 25.4) * 203));
    expect(Number.isInteger(mm(1.5))).toBe(true);
  });

  it('길이가 늘면 점도 는다', () => {
    expect(mm(10)).toBeGreaterThan(mm(5));
  });
});
