import { afterEach, describe, expect, it, vi } from 'vitest';

const freshTexts = async () => {
  vi.resetModules();

  return import('@omf-mes/i18n');
};

describe('고른 언어의 문구만 받는다', () => {
  afterEach(() => {
    vi.resetModules();
  });

  it('받은 언어의 문구를 낸다', async () => {
    const texts = await freshTexts();

    await texts.loadLocale('vi');
    texts.setLocale('vi');

    expect(texts.messages.common.shell.brand).toBe('OMF-MES Di động');
  });

  it('받지 않은 언어의 문구를 읽으면 빈 값을 내지 않고 멈춘다', async () => {
    const texts = await freshTexts();

    await texts.loadLocale('vi');
    texts.setLocale('ko');

    expect(() => texts.messages.common).toThrow('ko 문구를 받기 전에 문구를 읽었습니다');
  });

  it('같은 언어를 다시 받아도 먼저 받은 문구를 그대로 쓴다', async () => {
    const texts = await freshTexts();

    await texts.loadLocale('ko');
    texts.setLocale('ko');
    const first = texts.messages.common;
    await texts.loadLocale('ko');

    expect(texts.messages.common).toBe(first);
  });
});
