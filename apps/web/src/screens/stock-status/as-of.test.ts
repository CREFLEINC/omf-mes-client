import { describe, expect, it } from 'vitest';

import { formatTransactionAt } from './as-of';

describe('formatTransactionAt — 표의 최근 거래 표기', () => {
  it('계약 값을 「yyyy-MM-dd HH:mm」으로 옮긴다', () => {
    expect(formatTransactionAt('2026-08-06T09:12:00')).toBe('2026-08-06 09:12');
  });

  it('한 자리 수를 0으로 채운다', () => {
    expect(formatTransactionAt('2026-01-02T03:04:00')).toBe('2026-01-02 03:04');
  });

  it('같은 순간을 가리키는 두 표기가 같은 결과를 낸다', () => {
    expect(formatTransactionAt('2026-08-06T09:12:00+09:00')).toBe(
      formatTransactionAt('2026-08-06T00:12:00Z'),
    );
  });

  it('시간대가 붙은 계약 값을 그대로 돌려주지 않는다', () => {
    const shortened = formatTransactionAt('2026-08-06T09:12:00+09:00');

    expect(shortened).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
    expect(shortened).not.toContain('T');
  });

  it('공장 시각으로 낸다', () => {
    expect(formatTransactionAt('2026-08-06T09:12:00+09:00')).toBe('2026-08-06 07:12');
    expect(formatTransactionAt('2026-08-06T00:12:00Z')).toBe('2026-08-06 07:12');
  });

  it('값이 없으면 표기하지 않는다 — 호출부가 대시로 둔다', () => {
    expect(formatTransactionAt(null)).toBeNull();
    expect(formatTransactionAt('')).toBeNull();
  });

  it('깨진 값에는 표기를 지어내지 않는다', () => {
    expect(formatTransactionAt('어제쯤')).toBeNull();
  });
});
