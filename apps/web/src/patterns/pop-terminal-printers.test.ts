// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { shellPrintsRaw, terminalPrinters } from './pop-terminal-printers';

const withShell = (printers: Record<string, unknown>): void => {
  Object.defineProperty(window, 'pop', { configurable: true, value: { printers } });
};

afterEach(() => {
  Reflect.deleteProperty(window, 'pop');
});

describe('셸의 명령형 인쇄 가능 여부', () => {
  it('셸이 할 수 있다고 하면 참이다', async () => {
    withShell({ capabilities: vi.fn().mockResolvedValue({ raw: true }) });

    await expect(shellPrintsRaw()).resolves.toBe(true);
  });

  it('셸이 못 한다고 하면 거짓이다', async () => {
    withShell({ capabilities: vi.fn().mockResolvedValue({ raw: false }) });

    await expect(shellPrintsRaw()).resolves.toBe(false);
  });

  it('통로가 없으면 거짓이다', async () => {
    await expect(shellPrintsRaw()).resolves.toBe(false);
  });

  it('이 물음을 모르는 옛 셸이면 거짓이다', async () => {
    withShell({ list: vi.fn() });

    await expect(shellPrintsRaw()).resolves.toBe(false);
  });

  it('묻다가 실패해도 거짓이다 — 인쇄를 멈추지 않는다', async () => {
    withShell({ capabilities: vi.fn().mockRejectedValue(new Error('통로 끊김')) });

    await expect(shellPrintsRaw()).resolves.toBe(false);
  });
});

describe('단말 프린터 목록', () => {
  it('통로가 없으면 null 이다', async () => {
    await expect(terminalPrinters()).resolves.toBeNull();
  });

  it('통로가 있으면 목록을 옮긴다', async () => {
    withShell({
      list: vi.fn().mockResolvedValue({
        printers: [{ name: 'LABEL-1', displayName: '라벨 1호' }],
        target: 'LABEL-1',
      }),
    });

    await expect(terminalPrinters()).resolves.toEqual([
      expect.objectContaining({ printerName: 'LABEL-1', displayName: '라벨 1호', isDefault: true }),
    ]);
  });
});
