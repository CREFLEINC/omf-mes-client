import { setLocale } from '@omf-mes/i18n';
import { afterEach, describe, expect, it } from 'vitest';

import { localName, masterName } from './master-name';

afterEach(() => {
  setLocale('ko');
});

describe('마스터 명칭', () => {
  it('한국어를 고르면 nameKo 를 쓴다', () => {
    setLocale('ko');

    expect(masterName({ nameKo: '생산 투입', nameVi: 'Đưa vào sản xuất' }, '원본')).toBe(
      '생산 투입',
    );
  });

  it('베트남어를 고르면 nameVi 를 쓴다', () => {
    setLocale('vi');

    expect(masterName({ nameKo: '생산 투입', nameVi: 'Đưa vào sản xuất' }, '원본')).toBe(
      'Đưa vào sản xuất',
    );
  });

  it('고른 언어의 이름이 없으면 원본으로 되돌린다', () => {
    setLocale('vi');

    expect(masterName({ nameKo: '생산 투입', nameVi: null }, '원본')).toBe('원본');
    expect(masterName({}, '원본')).toBe('원본');
  });

  it('공백만 있는 이름도 없는 것으로 본다', () => {
    setLocale('vi');

    expect(masterName({ nameVi: '   ' }, '원본')).toBe('원본');
  });

  it('이름의 둘레 공백을 뗀다', () => {
    setLocale('vi');

    expect(masterName({ nameVi: '  Đạt  ' }, '원본')).toBe('Đạt');
  });
});

describe('한국어 이름 옆에 베트남어 이름만 따로 오는 마스터 — 공정 · 설비 · 생산라인', () => {
  it('한국어 화면은 베트남어 이름이 있어도 원래 이름을 보인다', () => {
    setLocale('ko');

    expect(localName('사출', 'Ép phun')).toBe('사출');
  });

  it('베트남어 화면은 베트남어 이름을 보인다', () => {
    setLocale('vi');

    expect(localName('사출', ' Ép phun ')).toBe('Ép phun');
  });

  it('베트남어 이름이 비었으면 원래 이름을 보인다', () => {
    setLocale('vi');

    expect(localName('사출', null)).toBe('사출');
    expect(localName('사출', undefined)).toBe('사출');
    expect(localName('사출', '  ')).toBe('사출');
  });

  it('원래 이름이 없으면 없는 그대로 돌려준다', () => {
    setLocale('vi');

    expect(localName(null, null)).toBeNull();
    expect(localName(undefined, null)).toBeUndefined();
    expect(localName(null, 'Máy ép 1')).toBe('Máy ép 1');
  });
});
