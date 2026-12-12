import { afterEach, describe, expect, it, vi } from 'vitest';

import { todayIso } from './today';

afterEach(() => {
  vi.useRealTimers();
});

const offsetMinutes = new Date('2026-03-10T00:30:00+09:00').getTimezoneOffset();

describe('오늘', () => {
  it('로컬 달력의 날짜를 준다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 12, 0, 0));

    expect(todayIso()).toBe('2026-03-10');
  });

  it('한 자리 월·일을 0으로 채운다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 12, 0, 0));

    expect(todayIso()).toBe('2026-01-05');
  });

  it.runIf(offsetMinutes < 0)('UTC 날짜가 하루 이르더라도 로컬 날짜를 준다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 2, 10, 0, 30, 0));

    expect(new Date().toISOString().slice(0, 10)).toBe('2026-03-09');
    expect(todayIso()).toBe('2026-03-10');
  });
});
