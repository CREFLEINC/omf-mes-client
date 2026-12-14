import type { MobileRelease } from '@omf-mes/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  native: false,
  build: '7',
  handlers: new Map<string, Set<(event: unknown) => void>>(),
  download: vi.fn(),
  install: vi.fn(),
  canInstall: vi.fn(),
  openInstallPermissionSettings: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => host.native },
  registerPlugin: () => ({
    download: host.download,
    install: host.install,
    canInstall: host.canInstall,
    openInstallPermissionSettings: host.openInstallPermissionSettings,
    addListener: (event: string, handler: (payload: unknown) => void) => {
      const set = host.handlers.get(event) ?? new Set();
      set.add(handler);
      host.handlers.set(event, set);
      return Promise.resolve({ remove: () => Promise.resolve(void set.delete(handler)) });
    },
  }),
}));

vi.mock('@capacitor/app', () => ({
  App: { getInfo: () => Promise.resolve({ build: host.build }) },
}));

import { createAppUpdater } from './native';

const release: MobileRelease = {
  versionCode: 8,
  versionName: '1.0.8',
  sha256: 'a'.repeat(64),
  sizeBytes: 1000,
  required: false,
  minRequiredVersionCode: 1,
  publishedAt: '2026-12-14T00:00:00Z',
};

const emit = (event: string, payload: unknown) => {
  host.handlers.get(event)?.forEach((handler) => handler(payload));
};

const listenerCount = (event: string) => host.handlers.get(event)?.size ?? 0;

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('createAppUpdater', () => {
  beforeEach(() => {
    host.native = false;
    host.build = '7';
    host.handlers.clear();
    host.download.mockReset();
    host.install.mockReset();
    host.canInstall.mockReset();
    host.openInstallPermissionSettings.mockReset();
  });

  it('웹이면 currentVersionCode null', async () => {
    expect(await createAppUpdater().currentVersionCode()).toBeNull();
  });

  it('네이티브면 build "7" → 7', async () => {
    host.native = true;
    expect(await createAppUpdater().currentVersionCode()).toBe(7);
  });

  it('진행 이벤트를 비율로 넘긴다', async () => {
    host.download.mockImplementation(async () => {
      emit('downloadProgress', { receivedBytes: 250, totalBytes: 1000 });
      emit('downloadProgress', { receivedBytes: 1000, totalBytes: 1000 });
      return { path: '/data/updates/a.apk' };
    });
    const onProgress = vi.fn();

    const result = await createAppUpdater().download(release, 'https://x/apk', 'tok', onProgress);

    expect(result).toEqual({ path: '/data/updates/a.apk' });
    expect(onProgress.mock.calls).toEqual([[0.25], [1]]);
    expect(host.download).toHaveBeenCalledWith({
      url: 'https://x/apk',
      token: 'tok',
      sha256: release.sha256,
      sizeBytes: release.sizeBytes,
    });
  });

  it('전체 크기를 모르면 릴리스 크기로 비율을 구한다', async () => {
    host.download.mockImplementation(async () => {
      emit('downloadProgress', { receivedBytes: 500, totalBytes: 0 });
      return { path: '/p' };
    });
    const onProgress = vi.fn();

    await createAppUpdater().download(release, 'u', 't', onProgress);

    expect(onProgress).toHaveBeenCalledWith(0.5);
  });

  it('download 가 끝나면 리스너를 지운다', async () => {
    host.download.mockResolvedValue({ path: '/p' });

    await createAppUpdater().download(release, 'u', 't', vi.fn());
    expect(listenerCount('downloadProgress')).toBe(0);

    host.download.mockRejectedValue({ code: 'NETWORK' });
    await createAppUpdater()
      .download(release, 'u', 't', vi.fn())
      .catch(() => undefined);
    expect(listenerCount('downloadProgress')).toBe(0);
  });

  it('겹쳐 부르면 같은 진행 중 약속을 돌려주고 네이티브는 한 번만 부른다', async () => {
    let finish: (value: { path: string }) => void = () => undefined;
    host.download.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const updater = createAppUpdater();

    const first = updater.download(release, 'u', 't', vi.fn());
    const second = updater.download(release, 'u', 't', vi.fn());
    finish({ path: '/p' });

    expect(second).toBe(first);
    expect(await first).toEqual({ path: '/p' });
    expect(host.download).toHaveBeenCalledTimes(1);

    host.download.mockResolvedValue({ path: '/q' });
    expect(await updater.download(release, 'u', 't', vi.fn())).toEqual({ path: '/q' });
    expect(host.download).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['HASH_MISMATCH', 'HASH_MISMATCH'],
    ['SIZE_MISMATCH', 'SIZE_MISMATCH'],
    ['HTTP_503', 'HTTP_503'],
    ['NETWORK', 'NETWORK'],
    ['SOMETHING_ELSE', 'NETWORK'],
    [undefined, 'NETWORK'],
  ])('download 실패 코드 %s → %s', async (nativeCode, expected) => {
    host.download.mockRejectedValue({ code: nativeCode, message: 'boom' });

    const error = await createAppUpdater()
      .download(release, 'u', 't', vi.fn())
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);
    expect((error as Error & { code: string }).code).toBe(expected);
  });

  it('canInstall 과 설정 열기를 그대로 잇는다', async () => {
    host.canInstall.mockResolvedValue({ allowed: true });
    host.openInstallPermissionSettings.mockResolvedValue(undefined);
    const updater = createAppUpdater();

    expect(await updater.canInstall()).toBe(true);
    await updater.openInstallPermissionSettings();
    expect(host.openInstallPermissionSettings).toHaveBeenCalledTimes(1);
  });

  it('install 은 세션이 올라가면 끝나고 상태는 그대로 전달한다', async () => {
    host.install.mockResolvedValue(undefined);
    const onStatus = vi.fn();

    await createAppUpdater().install('/p', onStatus);
    expect(host.install).toHaveBeenCalledWith({ path: '/p' });

    emit('installStatus', { status: 'pending-user-action' });
    emit('installStatus', { status: 'failure', message: 'x' });
    await flush();

    expect(onStatus.mock.calls).toEqual([['pending-user-action'], ['failure']]);
    expect(listenerCount('installStatus')).toBe(0);
  });

  it('install 이 실패하면 리스너를 지운다', async () => {
    host.install.mockRejectedValue(new Error('no'));

    await expect(createAppUpdater().install('/p', vi.fn())).rejects.toThrow('no');
    expect(listenerCount('installStatus')).toBe(0);
  });
});
