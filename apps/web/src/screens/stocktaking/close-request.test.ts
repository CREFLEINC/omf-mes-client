import { describe, expect, it } from 'vitest';

import { toCountClose } from './close-request';
import { toBusinessDate } from './line-replace-request';

describe('toCountClose — 마감 본문', () => {
  it('본문이 영업일 하나다', () => {
    expect(toCountClose(new Date('2026-08-11T14:30:00+07:00'))).toEqual({
      businessDate: '2026-08-11',
    });
  });

  it.each<[string, Date, string]>([
    ['자정 직전', new Date('2026-08-11T23:59:59+07:00'), '2026-08-11'],
    ['자정 직후', new Date('2026-08-12T00:00:00+07:00'), '2026-08-12'],
    ['한 자리 달·일', new Date('2026-01-05T09:00:00+07:00'), '2026-01-05'],
    ['한국 자정 직후', new Date('2026-08-12T00:30:00+09:00'), '2026-08-11'],
  ])('%s의 영업일이 그날의 공장 날짜다', (_label, at, expected) => {
    expect(toCountClose(at).businessDate).toBe(expected);
  });

  it('영업일 파생을 치환과 한 곳에서 함께 쓴다', () => {
    for (const at of [
      new Date(2026, 7, 11, 23, 59, 59),
      new Date(2026, 7, 12, 0, 0, 0),
      new Date(2026, 11, 31, 22, 15),
    ]) {
      expect(toCountClose(at).businessDate).toBe(toBusinessDate(at));
    }
  });
});
