import type { MobileRelease } from '@omf-mes/api-client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  native: false,
  build: '7',
  version: '1.0.3',
  handlers: new Map<string, Set<(event: unknown) => void>>(),
  download: vi.fn(),
  install: vi.fn(),
  canInstall: vi.fn(),
  openInstallPermissionSettings: vi.fn(),
  failAdd: false,
  failRemove: false,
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
      if (host.failAdd) return Promise.reject(new Error('add failed'));
      return Promise.resolve({
        remove: () =>
          host.failRemove
            ? Promise.reject(new Error('remove failed'))
            : Promise.resolve(void set.delete(handler)),
      });
    },
  }),
}));

vi.mock('@capacitor/app', () => ({
  App: {
    getInfo: () => Promise.resolve({ build: host.build, version: host.version }),
    addListener: (event: string, handler: () => void) => {
      const key = `app:${event}`;
      const set = host.handlers.get(key) ?? new Set();
      set.add(handler);
      host.handlers.set(key, set);
      return Promise.resolve({ remove: () => Promise.resolve(void set.delete(handler)) });
    },
  },
}));

import { createAppUpdater, onAppResumed } from './native';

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
    host.version = '1.0.3';
    host.handlers.clear();
    host.download.mockReset();
    host.install.mockReset();
    host.canInstall.mockReset();
    host.openInstallPermissionSettings.mockReset();
    host.failAdd = false;
    host.failRemove = false;
  });

  it('웹이면 currentVersionCode null', async () => {
    expect(await createAppUpdater().currentVersionCode()).toBeNull();
  });

  it('웹이면 버전 이름도 null', async () => {
    expect(await createAppUpdater().currentVersionName()).toBeNull();
  });

  it('네이티브면 버전 이름을 그대로 준다', async () => {
    host.native = true;
    expect(await createAppUpdater().currentVersionName()).toBe('1.0.3');
  });

  it('네이티브라도 버전 이름이 비어 있으면 null', async () => {
    host.native = true;
    host.version = '';
    expect(await createAppUpdater().currentVersionName()).toBeNull();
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

  it('해시가 다른 릴리스를 받는 중이면 BUSY 로 거부하고, 같은 해시면 합류한다', async () => {
    let finish: (value: { path: string }) => void = () => undefined;
    host.download.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const updater = createAppUpdater();

    const first = updater.download(release, 'u', 't', vi.fn());
    const same = updater.download({ ...release }, 'u', 't', vi.fn());
    const other = await updater
      .download({ ...release, versionCode: 9, sha256: 'b'.repeat(64) }, 'u', 't', vi.fn())
      .catch((caught: unknown) => caught);

    expect(same).toBe(first);
    expect((other as Error & { code: string }).code).toBe('BUSY');
    finish({ path: '/p' });
    expect(await first).toEqual({ path: '/p' });
    expect(host.download).toHaveBeenCalledTimes(1);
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
    host.install.mockResolvedValue({ sessionId: 5 });
    host.download.mockResolvedValue({ path: '/p' });
    const onStatus = vi.fn();
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());

    await updater.install('/p', onStatus);
    expect(host.install).toHaveBeenCalledWith({ path: '/p' });

    emit('installStatus', { sessionId: 5, status: 'pending-user-action' });
    emit('installStatus', { sessionId: 5, status: 'failure', message: 'x' });
    await flush();

    expect(onStatus.mock.calls).toEqual([['pending-user-action'], ['failure']]);
    expect(listenerCount('installStatus')).toBe(0);
  });

  it('proceed 가 false 면 네이티브 설치를 부르지 않는다', async () => {
    host.install.mockResolvedValue(undefined);
    host.download.mockResolvedValue({ path: '/p' });
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());
    const proceed = vi.fn(() => false);

    const error = await updater.install('/p', vi.fn(), proceed).catch((caught: unknown) => caught);

    expect(proceed).toHaveBeenCalledTimes(1);
    expect((error as { code?: string }).code).toBe('CANCELLED');
    expect(host.install).not.toHaveBeenCalled();
    expect(listenerCount('installStatus')).toBe(0);
  });

  it('proceed 가 true 면 그대로 설치한다', async () => {
    host.install.mockResolvedValue(undefined);
    host.download.mockResolvedValue({ path: '/p' });
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());

    await updater.install('/p', vi.fn(), () => true);

    expect(host.install).toHaveBeenCalledWith({ path: '/p' });
  });

  it('다른 세션의 설치 결과는 무시하고, 제 세션의 마지막 결과에만 리스너를 지운다', async () => {
    host.install.mockResolvedValue({ sessionId: 7 });
    host.download.mockResolvedValue({ path: '/p' });
    const onStatus = vi.fn();
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());

    await updater.install('/p', onStatus);

    emit('installStatus', { sessionId: 6, status: 'failure', message: 'old' });
    await flush();
    expect(onStatus).not.toHaveBeenCalled();
    expect(listenerCount('installStatus')).toBe(1);

    emit('installStatus', { sessionId: 7, status: 'pending-user-action' });
    emit('installStatus', { sessionId: 7, status: 'failure' });
    await flush();
    expect(onStatus.mock.calls).toEqual([['pending-user-action'], ['failure']]);
    expect(listenerCount('installStatus')).toBe(0);
  });

  it('세션 번호를 받기 전에 온 제 세션 결과도 놓치지 않는다', async () => {
    host.install.mockImplementation(async () => {
      emit('installStatus', { sessionId: 3, status: 'failure', message: 'other' });
      emit('installStatus', { sessionId: 4, status: 'pending-user-action' });
      return { sessionId: 4 };
    });
    host.download.mockResolvedValue({ path: '/p' });
    const onStatus = vi.fn();
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());

    await updater.install('/p', onStatus);
    await flush();

    expect(onStatus.mock.calls).toEqual([['pending-user-action']]);
    expect(listenerCount('installStatus')).toBe(1);
  });

  it('install 이 실패하면 리스너를 지운다', async () => {
    host.install.mockRejectedValue(new Error('no'));
    host.download.mockResolvedValue({ path: '/p' });
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());

    await expect(updater.install('/p', vi.fn())).rejects.toThrow('no');
    expect(listenerCount('installStatus')).toBe(0);
  });

  it('install 은 이번에 받은 경로만 받는다', async () => {
    host.install.mockResolvedValue(undefined);
    host.download.mockResolvedValue({ path: '/new.apk' });
    const updater = createAppUpdater();

    const before = await updater.install('/old.apk', vi.fn()).catch((caught: unknown) => caught);
    expect((before as Error & { code: string }).code).toBe('NOT_DOWNLOADED');

    await updater.download(release, 'u', 't', vi.fn());
    const stale = await updater.install('/old.apk', vi.fn()).catch((caught: unknown) => caught);
    expect((stale as Error & { code: string }).code).toBe('NOT_DOWNLOADED');
    expect(host.install).not.toHaveBeenCalled();

    await updater.install('/new.apk', vi.fn());
    expect(host.install).toHaveBeenCalledWith({ path: '/new.apk' });
  });

  it('리스너 정리가 실패해도 원래 오류 코드를 돌려준다', async () => {
    host.download.mockRejectedValue({ code: 'HASH_MISMATCH' });
    host.failRemove = true;

    const error = await createAppUpdater()
      .download(release, 'u', 't', vi.fn())
      .catch((caught: unknown) => caught);

    expect((error as Error & { code: string }).code).toBe('HASH_MISMATCH');

    host.failRemove = false;
    host.failAdd = true;
    host.download.mockRejectedValue({ code: 'SIZE_MISMATCH' });
    const second = await createAppUpdater()
      .download(release, 'u', 't', vi.fn())
      .catch((caught: unknown) => caught);

    expect((second as Error & { code: string }).code).toBe('SIZE_MISMATCH');
  });

  it('install 을 겹쳐 부르면 진행 중인 것을 돌려준다', async () => {
    let finish: () => void = () => undefined;
    host.install.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    host.download.mockResolvedValue({ path: '/p' });
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());

    const first = updater.install('/p', vi.fn());
    const second = updater.install('/p', vi.fn());
    finish();

    expect(second).toBe(first);
    await first;
    expect(host.install).toHaveBeenCalledTimes(1);
  });

  it('설치 중에 다른 경로로 부르면 NOT_DOWNLOADED', async () => {
    host.install.mockReturnValue(new Promise<void>(() => undefined));
    host.download.mockResolvedValue({ path: '/new.apk' });
    const updater = createAppUpdater();
    await updater.download(release, 'u', 't', vi.fn());
    void updater.install('/new.apk', vi.fn());

    const error = await updater.install('/old.apk', vi.fn()).catch((caught: unknown) => caught);

    expect((error as Error & { code: string }).code).toBe('NOT_DOWNLOADED');
    expect(host.install).toHaveBeenCalledTimes(1);
  });
});

describe('onAppResumed', () => {
  beforeEach(() => {
    host.native = false;
    host.handlers.clear();
  });

  const showPage = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: state });
    document.dispatchEvent(new Event('visibilitychange'));
  };

  it('화면이 다시 보이면 알리고, 가려질 때와 해제 뒤에는 알리지 않는다', () => {
    const listener = vi.fn();
    const stop = onAppResumed(listener);

    showPage('hidden');
    expect(listener).not.toHaveBeenCalled();
    showPage('visible');
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    showPage('visible');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('네이티브면 앱 resume 도 알리고, 해제하면 리스너를 지운다', async () => {
    host.native = true;
    const listener = vi.fn();
    const stop = onAppResumed(listener);
    await flush();

    emit('app:resume', undefined);
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    await flush();
    expect(listenerCount('app:resume')).toBe(0);
  });
});
