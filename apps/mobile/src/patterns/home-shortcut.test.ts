import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  native: true,
  store: new Map<string, string>(),
  request: vi.fn<() => Promise<{ requested: boolean; reason?: string }>>(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => host.native },
  registerPlugin: () => ({ requestHomeShortcut: () => host.request() }),
}));

vi.mock('./local-store', () => ({
  readLocal: (key: string) => Promise.resolve(host.store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    host.store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    host.store.delete(key);
    return Promise.resolve();
  },
}));

const load = async () => {
  vi.resetModules();
  return import('./home-shortcut');
};

beforeEach(() => {
  host.native = true;
  host.store.clear();
  host.request.mockReset();
  host.request.mockResolvedValue({ requested: true });
});

describe('홈 화면 바로가기 요청', () => {
  it('처음 한 번만 홈 화면 추가를 요청한다', async () => {
    const { askHomeShortcutOnce } = await load();

    await Promise.all([askHomeShortcutOnce(), askHomeShortcutOnce()]);
    await askHomeShortcutOnce();

    expect(host.request).toHaveBeenCalledTimes(1);
  });

  it('이미 요청했으면 다시 묻지 않는다', async () => {
    await (await load()).askHomeShortcutOnce();
    host.request.mockClear();

    await (await load()).askHomeShortcutOnce();

    expect(host.request).not.toHaveBeenCalled();
  });

  it.each(['already-pinned', 'unsupported'] as const)(
    '바로가기가 있거나 런처가 못 하면(%s) 다음에 다시 묻지 않는다',
    async (reason) => {
      host.request.mockResolvedValue({ requested: false, reason });
      await (await load()).askHomeShortcutOnce();

      await (await load()).askHomeShortcutOnce();

      expect(host.request).toHaveBeenCalledTimes(1);
    },
  );

  it('요청을 띄우지 못하면(failed) 기록하지 않고 다음에 다시 묻는다', async () => {
    host.request.mockResolvedValueOnce({ requested: false, reason: 'failed' });
    const { askHomeShortcutOnce } = await load();
    await askHomeShortcutOnce();

    expect(host.store.size).toBe(0);

    await askHomeShortcutOnce();

    expect(host.request).toHaveBeenCalledTimes(2);
    expect(host.store.size).toBe(1);
  });

  it('요청이 실패해도 앱을 멈추지 않고 다시 묻지 않는다', async () => {
    host.request.mockRejectedValue(new Error('not implemented'));
    await expect((await load()).askHomeShortcutOnce()).resolves.toBeUndefined();

    await (await load()).askHomeShortcutOnce();

    expect(host.request).toHaveBeenCalledTimes(1);
  });

  it('웹 · POP 에서는 묻지 않는다', async () => {
    host.native = false;

    await (await load()).askHomeShortcutOnce();

    expect(host.request).not.toHaveBeenCalled();
    expect(host.store.size).toBe(0);
  });

  it('앱이 화면에 보이지 않으면 묻지 않고 다음에 묻는다', async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    try {
      await (await load()).askHomeShortcutOnce();
    } finally {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    }

    expect(host.request).not.toHaveBeenCalled();
    expect(host.store.size).toBe(0);

    await (await load()).askHomeShortcutOnce();

    expect(host.request).toHaveBeenCalledTimes(1);
  });
});
