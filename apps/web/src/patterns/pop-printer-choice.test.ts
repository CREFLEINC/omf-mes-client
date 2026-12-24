// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';

import { chooseTerminalPrinter, PC_PRINTER_KEY } from './pop-printer-choice';

const withShell = (printers: Record<string, unknown>): void => {
  Object.defineProperty(window, 'pop', { configurable: true, value: { printers } });
};

afterEach(() => {
  Reflect.deleteProperty(window, 'pop');
  globalThis.localStorage.clear();
});

describe('프린터 고르기 — Windows 기본 프린터도 바꾼다', () => {
  it('셸에 고른 프린터를 기본으로 정해 달라고 한다', async () => {
    const setDefault = vi.fn().mockResolvedValue({ applied: true });
    withShell({ setDefault });

    await expect(chooseTerminalPrinter('PRN-B')).resolves.toBe('set');
    expect(setDefault).toHaveBeenCalledWith('PRN-B');
    expect(globalThis.localStorage.getItem(PC_PRINTER_KEY)).toBe('PRN-B');
  });

  it('셸이 바꾸지 못하면 실패를 알리되 고른 것은 기억한다', async () => {
    withShell({ setDefault: vi.fn().mockRejectedValue(new Error('권한 없음')) });

    await expect(chooseTerminalPrinter('PRN-B')).resolves.toBe('failed');
    expect(globalThis.localStorage.getItem(PC_PRINTER_KEY)).toBe('PRN-B');
  });

  it('바꿀 수 없는 셸 · 브라우저에서는 고른 것만 기억한다', async () => {
    withShell({ setDefault: vi.fn().mockResolvedValue({ applied: false }) });
    await expect(chooseTerminalPrinter('PRN-B')).resolves.toBe('unsupported');

    Reflect.deleteProperty(window, 'pop');
    await expect(chooseTerminalPrinter('PRN-C')).resolves.toBe('unsupported');
    expect(globalThis.localStorage.getItem(PC_PRINTER_KEY)).toBe('PRN-C');
  });
});
