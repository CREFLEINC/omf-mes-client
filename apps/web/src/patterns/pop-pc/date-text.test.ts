import { describe, expect, it } from 'vitest';

import { isoDateOf } from './date-text';

describe('isoDateOf', () => {
  it('숫자 여덟 자리를 날짜로 읽고 없는 날짜는 받지 않는다', () => {
    expect(isoDateOf('20261205')).toBe('2026-12-05');
    expect(isoDateOf('2026-12-05')).toBe('2026-12-05');
    expect(isoDateOf('2026-02-31')).toBeNull();
    expect(isoDateOf('2026-13-01')).toBeNull();
    expect(isoDateOf('2026-1')).toBeNull();
  });
});
