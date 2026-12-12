import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  addDays,
  defaultPeriod,
  formatDate,
  readPeriod,
  toPeriodQuery,
  validatePeriod,
} from './period';

const t = messages.inboundSchedule;

describe('validatePeriod', () => {
  it('둘 다 비어 있으면 조회할 수 있다', () => {
    expect(validatePeriod({ from: '', to: '' })).toBeNull();
  });

  it('시작만 채워도 조회할 수 있다', () => {
    expect(validatePeriod({ from: '2026-08-01', to: '' })).toBeNull();
  });

  it('종료만 채워도 조회할 수 있다', () => {
    expect(validatePeriod({ from: '', to: '2026-08-31' })).toBeNull();
  });

  it('둘 다 채우고 순서가 맞으면 조회할 수 있다', () => {
    expect(validatePeriod({ from: '2026-08-01', to: '2026-08-31' })).toBeNull();
  });

  it('같은 날짜는 뒤집힌 것이 아니다', () => {
    expect(validatePeriod({ from: '2026-08-10', to: '2026-08-10' })).toBeNull();
  });

  it('종료가 시작보다 앞서면 사유를 낸다', () => {
    expect(validatePeriod({ from: '2026-08-31', to: '2026-08-01' })).toBe(t.reasons.periodReversed);
  });

  it.each(['2026-02-31', '2026-13-01', '2026-08-32', '2025-02-29'])(
    '없는 날짜(%s)는 사유를 낸다',
    (value) => {
      expect(validatePeriod({ from: value, to: '' })).toBe(t.reasons.periodInvalid);
    },
  );

  it.each(['2026-8-1', '20260801', '오늘', '2026-08-01T00:00:00Z'])(
    '형식이 깨진 값(%s)은 사유를 낸다',
    (value) => {
      expect(validatePeriod({ from: '', to: value })).toBe(t.reasons.periodInvalid);
    },
  );

  it('윤년 2월 29일은 있는 날짜다', () => {
    expect(validatePeriod({ from: '2028-02-29', to: '' })).toBeNull();
  });

  it('한쪽이 깨졌으면 뒤집힘보다 형식 사유가 앞선다', () => {
    expect(validatePeriod({ from: '2026-02-31', to: '2026-01-01' })).toBe(t.reasons.periodInvalid);
  });
});

describe('toPeriodQuery', () => {
  it('두 날짜를 계약 쿼리 이름으로 옮긴다', () => {
    expect(toPeriodQuery({ from: '2026-08-01', to: '2026-08-31' })).toEqual({
      expectedReceiptDateFrom: '2026-08-01',
      expectedReceiptDateTo: '2026-08-31',
    });
  });

  it('비어 있는 쪽은 키를 만들지 않는다', () => {
    expect(toPeriodQuery({ from: '2026-08-01', to: '' })).toEqual({
      expectedReceiptDateFrom: '2026-08-01',
    });
    expect(toPeriodQuery({ from: '', to: '2026-08-31' })).toEqual({
      expectedReceiptDateTo: '2026-08-31',
    });
  });

  it('둘 다 비어 있으면 빈 쿼리다', () => {
    expect(toPeriodQuery({ from: '', to: '' })).toEqual({});
  });
});

const FALLBACK = { from: '2026-09-23', to: '2026-11-18' };

describe('defaultPeriod · addDays · formatDate', () => {
  it('오늘 앞뒤로 4주다 — 달·해를 넘어도 맞다', () => {
    expect(defaultPeriod('2026-10-21')).toEqual(FALLBACK);
    expect(defaultPeriod('2026-12-25')).toEqual({ from: '2026-11-27', to: '2027-01-22' });
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  });

  it('납기는 YYYY.MM.DD 로 쓴다', () => {
    expect(formatDate('2026-10-21')).toBe('2026.10.21');
  });
});

describe('readPeriod', () => {
  it('주소의 두 키를 그대로 읽는다', () => {
    expect(readPeriod(new URLSearchParams('from=2026-08-01&to=2026-08-31'), FALLBACK)).toEqual({
      from: '2026-08-01',
      to: '2026-08-31',
    });
  });

  it('키가 없으면 기본 기간, 비운 키는 빈 값이다', () => {
    expect(readPeriod(new URLSearchParams(''), FALLBACK)).toEqual(FALLBACK);
    expect(readPeriod(new URLSearchParams('from=&to='), FALLBACK)).toEqual({ from: '', to: '' });
  });

  it('형식이 깨진 값도 읽어 온다 — 조건 줄이 고칠 수 있어야 한다', () => {
    expect(readPeriod(new URLSearchParams('from=2026-02-31&to='), FALLBACK)).toEqual({
      from: '2026-02-31',
      to: '',
    });
  });
});
