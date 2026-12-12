import { describe, expect, it } from 'vitest';

import { terminalNow } from './terminal-clock';

describe('단말 시각', () => {
  it('초와 오프셋까지 갖춘 지역 시각을 만든다', () => {
    const value = terminalNow(new Date(2026, 8, 2, 9, 5, 7));

    expect(value).toMatch(/^2026-09-02T09:05:07[+-]\d{2}:\d{2}$/);
    expect(value.endsWith('Z')).toBe(false);
  });

  it('한 자리 수를 0으로 채운다', () => {
    expect(terminalNow(new Date(2026, 0, 3, 4, 5, 6))).toContain('2026-01-03T04:05:06');
  });
});
