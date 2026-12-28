import { afterEach, describe, expect, it } from 'vitest';

import { setLocale } from '@omf-mes/i18n';

import { masterName } from './master-name';

describe('마스터 명칭', () => {
  afterEach(() => {
    setLocale('ko');
  });

  it('고른 언어의 이름을 낸다', () => {
    setLocale('vi');

    expect(masterName({ nameKo: '생산 투입', nameVi: 'Đưa vào sản xuất' }, '원본')).toBe(
      'Đưa vào sản xuất',
    );
  });

  it('한국어를 고르면 한국어 이름을 낸다', () => {
    setLocale('ko');

    expect(masterName({ nameKo: '생산 투입', nameVi: 'Đưa vào sản xuất' }, '원본')).toBe(
      '생산 투입',
    );
  });

  it('고른 언어의 이름이 비면 원본을 낸다', () => {
    setLocale('vi');

    expect(masterName({ nameKo: '생산 투입', nameVi: null }, '원본')).toBe('원본');
    expect(masterName({}, '원본')).toBe('원본');
    expect(masterName({ nameVi: ' ' }, '원본')).toBe('원본');
  });
});
