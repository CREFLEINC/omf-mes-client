import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { AppUpdate } from './app-update/use-app-update';
import { HOME_SHORTCUT_ASKED_KEY } from './home-shortcut';

type Answer = { requested: boolean; reason?: string };

const host = vi.hoisted(() => ({
  store: new Map<string, string>(),
  request: vi.fn<() => Promise<{ requested: boolean; reason?: string }>>(),
}));

vi.mock('@capacitor/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@capacitor/core')>();

  return {
    ...actual,
    Capacitor: { ...actual.Capacitor, isNativePlatform: () => true },
    registerPlugin: (name: string) =>
      name === 'HomeShortcut'
        ? { requestHomeShortcut: () => host.request() }
        : actual.registerPlugin(name),
  };
});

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

const settledUpdate: AppUpdate = {
  decision: { kind: 'none' },
  settled: true,
  snooze: () => Promise.resolve(),
};

const renderFresh = async () => {
  vi.resetModules();
  const { AppUpdateContext } = await import('./app-update/use-app-update');
  const { useHomeShortcutOnce } = await import('./use-home-shortcut');
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AppUpdateContext value={settledUpdate}>{children}</AppUpdateContext>
  );

  return renderHook(() => useHomeShortcutOnce(), { wrapper });
};

const setVisibility = async (value: DocumentVisibilityState) => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, value });
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

beforeEach(() => {
  host.store.clear();
  host.request.mockReset();
});

describe('홈 화면 바로가기 훅', () => {
  it('요청 중 앱이 가려져 실패하면 다시 보일 때 다시 묻는다', async () => {
    let answer: (value: Answer) => void = () => undefined;
    host.request.mockImplementationOnce(
      () =>
        new Promise<Answer>((resolve) => {
          answer = resolve;
        }),
    );
    host.request.mockResolvedValue({ requested: true });

    await renderFresh();
    await flush();
    expect(host.request).toHaveBeenCalledTimes(1);

    await setVisibility('hidden');
    await act(async () => {
      answer({ requested: false, reason: 'failed' });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(host.store.has(HOME_SHORTCUT_ASKED_KEY)).toBe(false);

    await setVisibility('visible');

    expect(host.request).toHaveBeenCalledTimes(2);
    expect(host.store.has(HOME_SHORTCUT_ASKED_KEY)).toBe(true);
  });

  it('요청이 뜬 뒤에는 다시 묻지 않는다', async () => {
    host.request.mockResolvedValue({ requested: true });

    await renderFresh();
    await flush();
    await setVisibility('hidden');
    await setVisibility('visible');

    expect(host.request).toHaveBeenCalledTimes(1);
    expect(host.store.has(HOME_SHORTCUT_ASKED_KEY)).toBe(true);
  });
});
