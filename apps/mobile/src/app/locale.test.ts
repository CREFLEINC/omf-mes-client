import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  LOCALES,
  activeLocale,
  ko,
  messages,
  resolveLocale,
  setLocale,
  type Messages,
} from '@omf-mes/i18n';

describe('언어 고르기', () => {
  const registry = LOCALES as unknown as Record<string, Messages>;
  const real = registry.vi;

  const marked = (label: string): Messages =>
    ({ ...ko, shellHome: { ...ko.shellHome, label } }) as unknown as Messages;

  beforeEach(() => {
    setLocale('ko');
  });

  afterEach(() => {
    registry.vi = real as Messages;
    setLocale('ko');
  });

  it('고른 언어의 묶음이 화면이 읽는 자리로 나온다', () => {
    registry.vi = marked('VI-표식');

    setLocale('vi');

    expect(activeLocale()).toBe('vi');
    expect(messages.shellHome.label).toBe('VI-표식');
  });

  it('고르지 않은 채로 두면 한국어를 낸다', () => {
    registry.vi = marked('VI-표식');

    expect(activeLocale()).toBe('ko');
    expect(messages.shellHome.label).toBe(ko.shellHome.label);
    expect(messages.common).toBe(ko.common);
  });

  it('고른 언어를 바꾸면 그때마다 따라간다', () => {
    registry.vi = marked('VI-표식');

    setLocale('vi');
    expect(messages.shellHome.label).toBe('VI-표식');

    setLocale('ko');
    expect(messages.shellHome.label).toBe(ko.shellHome.label);
  });

  describe('기기가 주는 언어표를 묶음으로 옮긴다', () => {
    it('지역까지 붙은 표를 받는다', () => {
      expect(resolveLocale(['vi-VN'])).toBe('vi');
      expect(resolveLocale(['ko-KR'])).toBe('ko');
    });

    it('대소문자를 가리지 않는다', () => {
      expect(resolveLocale(['VI-vn'])).toBe('vi');
    });

    it('아는 것이 나올 때까지 앞에서부터 본다', () => {
      expect(resolveLocale(['en-US', 'vi-VN', 'ko-KR'])).toBe('vi');
    });

    it('프로토타입에 있는 이름을 언어로 보지 않는다', () => {
      expect(resolveLocale(['constructor'])).toBe('ko');
    });

    it('아는 것이 하나도 없으면 한국어로 둔다', () => {
      expect(resolveLocale(['en-US', 'ja-JP'])).toBe('ko');
      expect(resolveLocale([])).toBe('ko');
    });
  });
});
