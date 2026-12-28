import { ko, vi } from '@omf-mes/i18n/locales';
import { describe, expect, it } from 'vitest';

describe('목록 전체 건수 문구', () => {
  it('서버가 세기를 멈춘 건수는 그 수 이상으로 적는다', () => {
    expect(ko.screenPatterns.pageNav.total(1000, true)).toBe('총 1,000건 이상');
    expect(vi.screenPatterns.pageNav.total(1000, true)).toBe('Tổng từ 1,000 mục trở lên');
  });

  it('다 센 건수는 천 단위를 언어와 상관없이 쉼표로 나눠 적는다', () => {
    expect(ko.screenPatterns.pageNav.total(1234)).toBe('총 1,234건');
    expect(vi.screenPatterns.pageNav.total(1234)).toBe('Tổng 1,234 mục');
  });
});
