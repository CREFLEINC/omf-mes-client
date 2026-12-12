import { describe, expect, it } from 'vitest';

import { classifyExpiry, EXPIRY_SOON_DAYS } from './expiry';

const TODAY = new Date(2026, 7, 8);

const inDays = (days: number): string => {
  const at = new Date(TODAY.getFullYear(), TODAY.getMonth(), TODAY.getDate() + days);
  const pad = (value: number): string => String(value).padStart(2, '0');

  return `${String(at.getFullYear())}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
};

describe('classifyExpiry — 경계', () => {
  it('유효기한이 없으면 표식이 없다', () => {
    expect(classifyExpiry(null, TODAY)).toBe('none');
  });

  it('어제 지난 것은 경과다', () => {
    expect(classifyExpiry(inDays(-1), TODAY)).toBe('passed');
  });

  it('오늘이면 임박이고 경과가 아니다', () => {
    expect(classifyExpiry(inDays(0), TODAY)).toBe('soon');
  });

  it('내일이면 임박이다', () => {
    expect(classifyExpiry(inDays(1), TODAY)).toBe('soon');
  });

  it('기준 일수째는 임박이다', () => {
    expect(classifyExpiry(inDays(EXPIRY_SOON_DAYS), TODAY)).toBe('soon');
  });

  it('기준 일수 + 1일째는 표식이 없다', () => {
    expect(classifyExpiry(inDays(EXPIRY_SOON_DAYS + 1), TODAY)).toBe('none');
  });

  it('한참 뒤면 표식이 없다', () => {
    expect(classifyExpiry(inDays(365), TODAY)).toBe('none');
  });
});

describe('classifyExpiry — 기준 일수 상수', () => {
  it('기준 일수가 30일이다', () => {
    expect(EXPIRY_SOON_DAYS).toBe(30);
  });

  it('상수가 양의 정수다', () => {
    expect(Number.isInteger(EXPIRY_SOON_DAYS)).toBe(true);
    expect(EXPIRY_SOON_DAYS).toBeGreaterThan(0);
  });
});

describe('classifyExpiry — 시각과 깨진 값', () => {
  it('오늘의 시각이 판정을 바꾸지 않는다', () => {
    const morning = new Date(2026, 7, 8, 0, 1);
    const night = new Date(2026, 7, 8, 23, 59);

    expect(classifyExpiry(inDays(EXPIRY_SOON_DAYS), morning)).toBe('soon');
    expect(classifyExpiry(inDays(EXPIRY_SOON_DAYS), night)).toBe('soon');
    expect(classifyExpiry(inDays(-1), night)).toBe('passed');
  });

  it('해를 넘겨도 날짜 수로 센다', () => {
    const yearEnd = new Date(2026, 11, 20);

    expect(classifyExpiry('2027-01-05', yearEnd)).toBe('soon');
    expect(classifyExpiry('2026-12-19', yearEnd)).toBe('passed');
    expect(classifyExpiry('2027-03-01', yearEnd)).toBe('none');
  });

  it('없는 날짜와 형식이 다른 값은 표식이 없다', () => {
    expect(classifyExpiry('2026-02-31', TODAY)).toBe('none');
    expect(classifyExpiry('2026-13-01', TODAY)).toBe('none');
    expect(classifyExpiry('2026-08-08T09:12:00+09:00', TODAY)).toBe('none');
    expect(classifyExpiry('', TODAY)).toBe('none');
    expect(classifyExpiry('어제', TODAY)).toBe('none');
  });
});
