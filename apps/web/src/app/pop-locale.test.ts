// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

const bootWith = async (languages: readonly string[]) => {
  vi.spyOn(globalThis.navigator, 'languages', 'get').mockReturnValue(languages);
  vi.resetModules();
  await import('./pop-locale');

  return { ...(await import('@omf-mes/i18n')), ...(await import('@omf-mes/i18n/locales')) };
};

describe('POP 언어 — 설정에서 고른 언어가 먼저, 없으면 운영체제 표시 언어를 따른다', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.localStorage.clear();
    document.documentElement.lang = 'ko';
  });

  it('설정에서 베트남어를 골라 두었으면 한국어 Windows 에서도 베트남어다', async () => {
    window.localStorage.setItem('omf-mes.shell.locale', 'vi');
    const { activeLocale, messages, vi: viMessages } = await bootWith(['ko-KR']);

    expect(activeLocale()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
    expect(messages.workStart).toBe(viMessages.workStart);
  });

  it('저장된 값이 모르는 언어면 운영체제 표시 언어를 따른다', async () => {
    window.localStorage.setItem('omf-mes.shell.locale', 'ja');
    const { activeLocale } = await bootWith(['vi-VN']);

    expect(activeLocale()).toBe('vi');
  });

  it('베트남어 Windows 면 POP 화면 문구가 베트남어다', async () => {
    const { activeLocale, ko, messages, vi: viMessages } = await bootWith(['vi-VN', 'en-US']);

    expect(activeLocale()).toBe('vi');
    expect(document.documentElement.lang).toBe('vi');
    expect(messages.workStart).toBe(viMessages.workStart);
    expect(messages.workStart).not.toBe(ko.workStart);
  });

  it('한국어 Windows 면 한국어다', async () => {
    const { activeLocale, ko, messages } = await bootWith(['ko-KR']);

    expect(activeLocale()).toBe('ko');
    expect(messages.workStart).toBe(ko.workStart);
  });

  it('모르는 언어면 한국어로 둔다', async () => {
    const { activeLocale } = await bootWith(['en-US', 'ja-JP']);

    expect(activeLocale()).toBe('ko');
    expect(document.documentElement.lang).toBe('ko');
  });
});
