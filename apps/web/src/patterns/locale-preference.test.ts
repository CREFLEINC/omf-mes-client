// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LOCALE_STORAGE_KEY,
  rememberLocale,
  startingLocale,
  storedLocale,
} from './locale-preference';

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  vi.restoreAllMocks();
});

const withBrowserLanguages = (languages: readonly string[]): void => {
  vi.spyOn(globalThis.navigator, 'languages', 'get').mockReturnValue(languages);
};

describe('화면 언어 기억', () => {
  it('고른 적이 없으면 없다고 답한다', () => {
    expect(storedLocale()).toBeNull();
  });

  it('고른 값을 남기고 그대로 읽는다', () => {
    rememberLocale('vi');

    expect(globalThis.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('vi');
    expect(storedLocale()).toBe('vi');
  });

  it('모르는 값이 남아 있으면 없는 것으로 본다', () => {
    globalThis.localStorage.setItem(LOCALE_STORAGE_KEY, 'jp');

    expect(storedLocale()).toBeNull();
  });

  it('저장소가 던져도 화면을 세운다', () => {
    vi.spyOn(globalThis.Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('저장소가 막혔습니다');
    });
    vi.spyOn(globalThis.Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('저장소가 막혔습니다');
    });

    expect(storedLocale()).toBeNull();
    expect(() => {
      rememberLocale('vi');
    }).not.toThrow();
  });
});

describe('이번 판을 세울 언어', () => {
  it('고른 값이 있으면 기기 언어를 보지 않는다', () => {
    withBrowserLanguages(['ko-KR']);
    rememberLocale('vi');

    expect(startingLocale()).toBe('vi');
  });

  it('고른 적이 없는 첫 방문만 기기 언어를 본다', () => {
    withBrowserLanguages(['vi-VN', 'en-US']);

    expect(startingLocale()).toBe('vi');
  });

  it('모르는 기기 언어뿐이면 한국어로 선다', () => {
    withBrowserLanguages(['fr-FR']);

    expect(startingLocale()).toBe('ko');
  });

  it('기기가 선호 언어를 하나도 주지 않아도 선다', () => {
    withBrowserLanguages([]);

    expect(startingLocale()).toBe('ko');
  });
});
