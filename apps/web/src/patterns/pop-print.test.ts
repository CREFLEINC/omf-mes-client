// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { hasPrintBridge, renditionShell, sendToPrinter } from './pop-print';

const installShell = (save: (...args: never[]) => Promise<string>): void => {
  Object.defineProperty(window, 'pop', {
    value: { rendition: { save } },
    configurable: true,
  });
};

afterEach(() => {
  Reflect.deleteProperty(window, 'pop');
});

describe('셸 통로 집기', () => {
  it('셸이 없으면 null 이다 — 지어내지 않는다', () => {
    expect(renditionShell()).toBeNull();
    expect(hasPrintBridge()).toBe(false);
  });

  it('셸이 있으면 그 통로를 돌려준다', () => {
    const save = vi.fn(async () => '/tmp/label.png');
    installShell(save);

    expect(renditionShell()?.save).toBe(save);
    expect(hasPrintBridge()).toBe(true);
  });

  it('`save` 가 함수가 아니면 통로가 아니다', () => {
    Object.defineProperty(window, 'pop', { value: {}, configurable: true });
    expect(renditionShell()).toBeNull();

    Object.defineProperty(window, 'pop', { value: { rendition: {} }, configurable: true });
    expect(renditionShell()).toBeNull();

    Object.defineProperty(window, 'pop', {
      value: { rendition: { save: '함수가 아니다' } },
      configurable: true,
    });
    expect(renditionShell()).toBeNull();
  });
});

describe('프린터로 보내기', () => {
  it('보낸 것을 그대로 넘기고 성공을 돌려준다', async () => {
    const save = vi.fn(async () => '/tmp/label.png');
    installShell(save);

    const bytes = new Uint8Array([1, 2, 3]);
    const attempt = await sendToPrinter(bytes, 'lot-1', 'png');

    expect(attempt).toEqual({ kind: 'printed' });
    expect(save).toHaveBeenCalledTimes(1);

    const [sentBytes, label, now, format] = save.mock.calls[0] as unknown as [
      Uint8Array,
      string,
      string,
      string,
    ];
    expect(sentBytes).toBe(bytes);
    expect(label).toBe('lot-1');
    expect(format).toBe('png');
    expect(Number.isNaN(Date.parse(now))).toBe(false);
  });

  it('통로가 없으면 «시도하지 않았다»를 돌려준다 — 성공도 실패도 아니다', async () => {
    expect(await sendToPrinter(new Uint8Array([1]), 'lot-1', 'png')).toEqual({ kind: 'noBridge' });
  });

  it('셸이 던지면 실패로 돌려준다 — 던지지 않는다', async () => {
    installShell(vi.fn(async () => Promise.reject(new Error('프린터를 찾을 수 없습니다'))));

    await expect(sendToPrinter(new Uint8Array([1]), 'lot-1', 'tspl')).resolves.toEqual({
      kind: 'failed',
      reason: '프린터를 찾을 수 없습니다',
    });
  });

  it('Error 가 아닌 것을 던져도 사유를 남긴다', async () => {
    installShell(
      vi.fn(async () => {
        throw '문자열을 던졌다';
      }),
    );

    await expect(sendToPrinter(new Uint8Array([1]), 'lot-1', 'png')).resolves.toEqual({
      kind: 'failed',
      reason: '문자열을 던졌다',
    });
  });

  it('사유가 길면 계약이 받는 길이로 자른다', async () => {
    installShell(vi.fn(async () => Promise.reject(new Error('가'.repeat(900)))));

    const attempt = await sendToPrinter(new Uint8Array([1]), 'lot-1', 'png');

    expect(attempt.kind).toBe('failed');
    expect(attempt.kind === 'failed' && attempt.reason.length).toBe(500);
  });
});
