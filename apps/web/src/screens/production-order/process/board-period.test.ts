import { describe, expect, it } from 'vitest';
import {
  compactQty,
  dotDate,
  monthLabel,
  planMonth,
  shiftPlanMonth,
  weekLabel,
  weeksOf,
} from './board-period';

describe('생산 라인별 편성 보는 기간(사용자 결정 2026-12-02)', () => {
  it('월은 1일부터 말일까지', () => {
    const december = planMonth('2026-12-17');
    expect(december).toHaveLength(31);
    expect(december[0]).toBe('2026-12-01');
    expect(december.at(-1)).toBe('2026-12-31');
    expect(planMonth('2028-02-10')).toHaveLength(29);
    expect(planMonth('잘못된 날')).toEqual([]);
  });

  it('달을 옮기면 그 달 1일 — 해를 넘긴다', () => {
    expect(shiftPlanMonth('2026-12-17', 1)).toBe('2027-01-01');
    expect(shiftPlanMonth('2026-01-31', -1)).toBe('2025-12-01');
  });

  it('주 이름은 목요일이 든 달의 몇째 주', () => {
    expect(weekLabel('2026-11-30')).toBe('12월 1주');
    expect(weekLabel('2026-12-28')).toBe('12월 5주');
    expect(weekLabel('2026-12-28', '2026-12-01')).toBe('5주');
    /* 2027-01 첫 며칠은 목요일이 12월이라 「12월 5주」 — 1월 월 보기에서도 달 이름을 붙인다. */
    expect(weekLabel('2026-12-28', '2027-01-01')).toBe('12월 5주');
    expect(weekLabel('2027-01-04', '2027-01-15')).toBe('1주');
  });

  it('표기 — 「2026년 12월」 · 「12.02」', () => {
    expect(monthLabel('2026-12-02')).toBe('2026년 12월');
    expect(dotDate('2026-12-02')).toBe('12.02');
  });

  it('월 보기 머리 띠는 월요일마다 끊는다', () => {
    const weeks = weeksOf(planMonth('2026-12-01'));
    expect(weeks.map((week) => week.dates.length)).toEqual([6, 7, 7, 7, 4]);
    expect(weeks[0]?.monday).toBe('2026-11-30');
  });

  it('좁은 칸 수량 — 세 자리까지 그대로, 천 단위는 k', () => {
    expect(compactQty(390)).toBe('390');
    expect(compactQty(145.44)).toBe('145');
    expect(compactQty(0.25)).toBe('0.3');
    expect(compactQty(1200)).toBe('1.2k');
    expect(compactQty(1000)).toBe('1k');
    expect(compactQty(12_400)).toBe('12k');
  });
});
