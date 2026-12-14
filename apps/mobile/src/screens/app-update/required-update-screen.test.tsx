import { messages } from '@omf-mes/i18n';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MobileRelease } from '@omf-mes/api-client';

import type { InstallStatus } from '../../patterns/app-update/native';
import type { Outbox } from '../../patterns/outbox';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import {
  downloadError,
  fakeUpdater,
  installCancelled,
  sampleRelease,
} from '../../test/app-updater-fake';
import { RequiredUpdateScreen } from './required-update-screen';

const t = messages.appUpdate;

const outbox = vi.hoisted(() => ({
  loaded: true,
  pending: 0,
  countNow: null as number | null,
  unknown: false,
  rejected: [] as unknown[],
  flush: (() => Promise.resolve(null)) as () => Promise<unknown>,
  version: 0,
  listeners: new Set<() => void>(),
}));

const changeOutbox = (patch: Partial<typeof outbox>) => {
  Object.assign(outbox, patch, { version: outbox.version + 1 });
  for (const listener of outbox.listeners) listener();
};

vi.mock('../../patterns/outbox', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../patterns/outbox')>();
  const { useSyncExternalStore } = await import('react');

  return {
    ...actual,
    useOutbox: () => {
      useSyncExternalStore(
        (listener) => {
          outbox.listeners.add(listener);
          return () => outbox.listeners.delete(listener);
        },
        () => outbox.version,
      );

      return {
        loaded: outbox.loaded,
        pending: outbox.pending,
        rejected: outbox.rejected,
        flush: outbox.flush,
        pendingCountNow: () =>
          outbox.unknown ? null : (outbox.countNow ?? (outbox.loaded ? outbox.pending : null)),
      } as unknown as Outbox;
    },
  };
});

vi.mock('../../patterns/device-token', () => ({
  readDeviceToken: () => Promise.resolve('tok-1'),
  writeDeviceToken: () => Promise.resolve(),
  clearDeviceToken: () => Promise.resolve(),
  currentDeviceToken: () => 'tok-1',
}));

afterEach(() => {
  outbox.loaded = true;
  outbox.pending = 0;
  outbox.countNow = null;
  outbox.rejected = [];
  outbox.flush = () => Promise.resolve(null);
});

const release = sampleRelease({ versionCode: 3, minRequiredVersionCode: 3 });

const renderSwitchable = (updater = fakeUpdater()) => {
  const control = {
    switchTo: (_next: MobileRelease) => undefined as void,
    hide: () => undefined as void,
  };

  const Switchable = () => {
    const [current, setCurrent] = useState(release);
    const [shown, setShown] = useState(true);
    control.switchTo = setCurrent;
    control.hide = () => setShown(false);

    return shown ? <RequiredUpdateScreen release={current} /> : null;
  };

  renderWithProviders(
    <MemoryRouter>
      <Switchable />
    </MemoryRouter>,
    { fetch: createStubFetch([]), updater },
  );

  return {
    updater,
    switchTo: (next: MobileRelease) => act(() => control.switchTo(next)),
    hide: () => act(() => control.hide()),
  };
};

const newerRelease = sampleRelease({
  versionCode: 4,
  minRequiredVersionCode: 4,
  sha256: 'c'.repeat(64),
});

const comeBack = async () => {
  await act(async () => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
};

const renderScreen = (updater = fakeUpdater(), fetch = createStubFetch([])) => {
  renderWithProviders(
    <MemoryRouter>
      <RequiredUpdateScreen release={release} />
    </MemoryRouter>,
    { fetch, updater },
  );

  return updater;
};

describe('필수 갱신 화면', () => {
  it('제목과 「업데이트」를 보인다', () => {
    renderScreen();

    expect(screen.getByText(t.requiredTitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.update })).toBeEnabled();
  });

  it('pending 2 면 「업데이트」가 비활성이고 sendFirst(2) 를 보인다. 「보내기」는 flush 를 부른다', () => {
    const flush = vi.fn(() => Promise.resolve(null));
    outbox.pending = 2;
    outbox.flush = flush;

    renderScreen();

    expect(screen.getByRole('button', { name: t.update })).toBeDisabled();
    expect(screen.getByText(t.sendFirst(2))).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: t.sendNow }));

    expect(flush).toHaveBeenCalledTimes(1);
  });

  it('rejected 1 이면 rejectedKept(1) 을 보이고 업데이트는 막지 않는다', () => {
    outbox.rejected = [{ id: 'r-1' }];

    renderScreen();

    expect(screen.getByText(t.rejectedKept(1))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.update })).toBeEnabled();
    expect(screen.queryByRole('button', { name: t.sendNow })).not.toBeInTheDocument();
  });

  it('받는 동안 진행률을 보이고, 받은 파일 경로와 서버 주소 · 토큰으로 받는다', async () => {
    let finish: (value: { path: string }) => void = () => undefined;
    const updater = renderScreen(
      fakeUpdater({
        download: vi.fn((_release, _url, _token, onProgress: (ratio: number) => void) => {
          onProgress(0.42);
          return new Promise<{ path: string }>((resolve) => {
            finish = resolve;
          });
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));

    expect(await screen.findByText(t.downloading(42))).toBeInTheDocument();
    expect(updater.download).toHaveBeenCalledWith(
      release,
      'http://api.test/app/mobile-releases/latest/apk',
      'tok-1',
      expect.any(Function),
    );

    finish({ path: '/cache/update.apk' });

    expect(await screen.findByText(t.installing)).toBeInTheDocument();
    expect(updater.install).toHaveBeenCalledWith(
      '/cache/update.apk',
      expect.any(Function),
      expect.any(Function),
    );
  });

  it('HASH_MISMATCH 면 damaged + 「다시 받기」', async () => {
    const updater = renderScreen(
      fakeUpdater({ download: vi.fn(() => Promise.reject(downloadError('HASH_MISMATCH'))) }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));

    expect(await screen.findByText(t.damaged)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.retryDownload }));

    await waitFor(() => expect(updater.download).toHaveBeenCalledTimes(2));
  });

  it('canInstall false 면 allowInstall + 「설정 열기」', async () => {
    const canInstall = vi.fn(() => Promise.resolve(false));
    const updater = renderScreen(fakeUpdater({ canInstall }));

    fireEvent.click(screen.getByRole('button', { name: t.update }));

    expect(await screen.findByText(t.allowInstall)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.openSettings }));

    expect(updater.openInstallPermissionSettings).toHaveBeenCalledTimes(1);
    expect(updater.install).not.toHaveBeenCalled();

    canInstall.mockResolvedValue(true);
    fireEvent.click(screen.getByRole('button', { name: t.update }));

    await waitFor(() => expect(updater.install).toHaveBeenCalledTimes(1));
    expect(updater.download).toHaveBeenCalledTimes(1);
  });

  it('설정에서 허용하고 돌아오면 다시 누르지 않아도 설치한다', async () => {
    const canInstall = vi.fn(() => Promise.resolve(false));
    const updater = renderScreen(fakeUpdater({ canInstall }));

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    fireEvent.click(await screen.findByRole('button', { name: t.openSettings }));

    canInstall.mockResolvedValue(true);
    await comeBack();

    await waitFor(() => expect(updater.install).toHaveBeenCalledTimes(1));
    expect(updater.download).toHaveBeenCalledTimes(1);
    expect(updater.install).toHaveBeenCalledWith(
      '/cache/update.apk',
      expect.any(Function),
      expect.any(Function),
    );
    expect(await screen.findByText(t.installing)).toBeInTheDocument();
  });

  it('허용하지 않고 돌아오면 안내를 그대로 둔다', async () => {
    const canInstall = vi.fn(() => Promise.resolve(false));
    const updater = renderScreen(fakeUpdater({ canInstall }));

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.allowInstall);

    await comeBack();

    await waitFor(() => expect(canInstall).toHaveBeenCalledTimes(2));
    expect(updater.install).not.toHaveBeenCalled();
    expect(screen.getByText(t.allowInstall)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.openSettings })).toBeInTheDocument();
  });

  it('돌아왔을 때 미전송이 생겼으면 설치하지 않는다', async () => {
    const canInstall = vi.fn(() => Promise.resolve(false));
    const updater = renderScreen(fakeUpdater({ canInstall }));

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.allowInstall);

    canInstall.mockResolvedValue(true);
    act(() => {
      changeOutbox({ pending: 1 });
    });
    await comeBack();

    expect(updater.install).not.toHaveBeenCalled();
    expect(screen.getByText(t.sendFirst(1))).toBeInTheDocument();
    expect(screen.queryByText(t.installing)).not.toBeInTheDocument();
  });

  it('허용하지 않고 돌아오면 새로 받지 않는다', async () => {
    const canInstall = vi.fn(() => Promise.resolve(false));
    const { updater, switchTo } = renderSwitchable(fakeUpdater({ canInstall }));

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.allowInstall);

    switchTo(newerRelease);
    await comeBack();

    expect(updater.download).toHaveBeenCalledTimes(1);
    expect(updater.install).not.toHaveBeenCalled();
    expect(screen.getByText(t.allowInstall)).toBeInTheDocument();
  });

  it('기다리는 동안 릴리스가 바뀌면 자동으로 받지 않는다', async () => {
    const canInstall = vi.fn(() => Promise.resolve(false));
    const { updater, switchTo } = renderSwitchable(fakeUpdater({ canInstall }));

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.allowInstall);

    switchTo(newerRelease);
    canInstall.mockResolvedValue(true);
    await comeBack();

    expect(updater.download).toHaveBeenCalledTimes(1);
    expect(updater.install).not.toHaveBeenCalled();
    expect(screen.queryByText(t.allowInstall)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.update })).toBeEnabled();
  });

  it('구독을 지운 뒤 온 복귀 콜백은 설치하지 않는다', async () => {
    const keep = vi.spyOn(document, 'removeEventListener').mockImplementation(() => undefined);
    const canInstall = vi.fn(() => Promise.resolve(false));
    const updater = renderScreen(fakeUpdater({ canInstall }));

    try {
      fireEvent.click(screen.getByRole('button', { name: t.update }));
      await screen.findByText(t.allowInstall);

      canInstall.mockResolvedValue(true);
      await comeBack();
      await waitFor(() => expect(updater.install).toHaveBeenCalledTimes(1));

      await comeBack();

      expect(updater.install).toHaveBeenCalledTimes(1);
    } finally {
      keep.mockRestore();
    }
  });

  it('설치 직전에 릴리스가 바뀌면 옛 파일을 설치하지 않는다', async () => {
    let answer: (allowed: boolean) => void = () => undefined;
    const canInstall = vi.fn(() => Promise.resolve(false));
    const native = vi.fn();
    const { switchTo } = renderSwitchable(
      fakeUpdater({
        canInstall,
        install: vi.fn((_path: string, _onStatus: unknown, proceed?: () => boolean) => {
          if (proceed !== undefined && !proceed()) return Promise.reject(installCancelled());
          native();
          return Promise.resolve();
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.allowInstall);

    canInstall.mockResolvedValueOnce(true).mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    await comeBack();
    await waitFor(() => expect(canInstall).toHaveBeenCalledTimes(3));

    switchTo(newerRelease);
    await act(async () => {
      answer(true);
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(native).not.toHaveBeenCalled();
    expect(screen.queryByText(t.installing)).not.toBeInTheDocument();
  });

  it('설치를 거는 동안 릴리스가 바뀌면 옛 파일을 설치하지 않는다', async () => {
    let register: () => void = () => undefined;
    const native = vi.fn();
    const { switchTo } = renderSwitchable(
      fakeUpdater({
        install: vi.fn(async (_path: string, _onStatus: unknown, proceed?: () => boolean) => {
          await new Promise<void>((resolve) => {
            register = resolve;
          });
          if (proceed !== undefined && !proceed()) throw installCancelled();
          native();
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.installing);

    switchTo(newerRelease);
    await act(async () => {
      register();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(native).not.toHaveBeenCalled();
    expect(screen.queryByText(t.installFailed)).not.toBeInTheDocument();
  });

  it('필수 화면이 사라지면 설치하지 않는다', async () => {
    let answer: (allowed: boolean) => void = () => undefined;
    const canInstall = vi.fn(() => Promise.resolve(false));
    const native = vi.fn();
    const { hide } = renderSwitchable(
      fakeUpdater({
        canInstall,
        install: vi.fn((_path: string, _onStatus: unknown, proceed?: () => boolean) => {
          if (proceed !== undefined && !proceed()) return Promise.reject(installCancelled());
          native();
          return Promise.resolve();
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.allowInstall);

    canInstall.mockResolvedValueOnce(true).mockImplementationOnce(
      () =>
        new Promise<boolean>((resolve) => {
          answer = resolve;
        }),
    );
    await comeBack();
    await waitFor(() => expect(canInstall).toHaveBeenCalledTimes(3));

    hide();
    await act(async () => {
      answer(true);
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(native).not.toHaveBeenCalled();
  });

  it('설치 허용을 기다리는 중이 아니면 돌아와도 아무것도 하지 않는다', async () => {
    const updater = renderScreen();

    await comeBack();

    expect(updater.canInstall).not.toHaveBeenCalled();
    expect(updater.download).not.toHaveBeenCalled();
  });

  it('installStatus failure 면 installFailed + 「다시 설치」', async () => {
    let report: (status: InstallStatus) => void = () => undefined;
    const updater = renderScreen(
      fakeUpdater({
        install: vi.fn((_path: string, onStatus: (status: InstallStatus) => void) => {
          report = onStatus;
          onStatus('pending-user-action');
          return Promise.resolve();
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.installing);

    act(() => {
      report('failure');
    });

    expect(await screen.findByText(t.installFailed)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: t.retryInstall }));

    await waitFor(() => expect(updater.install).toHaveBeenCalledTimes(2));
    expect(updater.download).toHaveBeenCalledTimes(1);
  });

  it('미전송을 읽는 중에는 업데이트를 누를 수 없다', () => {
    outbox.loaded = false;

    renderScreen();

    expect(screen.getByRole('button', { name: t.update })).toBeDisabled();
    expect(screen.queryByText(t.sendFirst(0))).not.toBeInTheDocument();
  });

  it('받은 뒤 미전송이 생기면 설치하지 않는다', async () => {
    let finish: (value: { path: string }) => void = () => undefined;
    const updater = renderScreen(
      fakeUpdater({
        download: vi.fn(
          () =>
            new Promise<{ path: string }>((resolve) => {
              finish = resolve;
            }),
        ),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await waitFor(() => expect(updater.download).toHaveBeenCalledTimes(1));

    act(() => {
      changeOutbox({ pending: 1 });
    });
    await act(async () => {
      finish({ path: '/cache/update.apk' });
      await Promise.resolve();
    });

    expect(await screen.findByText(t.sendFirst(1))).toBeInTheDocument();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
    expect(updater.install).not.toHaveBeenCalled();
    expect(screen.queryByText(t.installing)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.update })).toBeDisabled();
  });

  it('설치 권한 확인 중 미전송이 생기면 설치하지 않는다', async () => {
    let answer: (allowed: boolean) => void = () => undefined;
    const updater = renderScreen(
      fakeUpdater({
        canInstall: vi.fn(
          () =>
            new Promise<boolean>((resolve) => {
              answer = resolve;
            }),
        ),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await waitFor(() => expect(updater.canInstall).toHaveBeenCalledTimes(1));

    act(() => {
      changeOutbox({ pending: 1 });
    });
    await act(async () => {
      answer(true);
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(updater.install).not.toHaveBeenCalled();
    expect(screen.getByText(t.sendFirst(1))).toBeInTheDocument();
    expect(screen.queryByText(t.installFailed)).not.toBeInTheDocument();
  });

  it('설치 직전에 미전송이 생기면 네이티브 설치를 부르지 않고 막힌 상태로 돌아간다', async () => {
    let register: () => void = () => undefined;
    const native = vi.fn();
    renderScreen(
      fakeUpdater({
        install: vi.fn(async (_path: string, _onStatus: unknown, proceed?: () => boolean) => {
          await new Promise<void>((resolve) => {
            register = resolve;
          });
          if (proceed !== undefined && !proceed()) throw installCancelled();
          native();
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.installing);

    act(() => {
      changeOutbox({ pending: 1 });
    });
    await act(async () => {
      register();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(native).not.toHaveBeenCalled();
    expect(screen.getByText(t.sendFirst(1))).toBeInTheDocument();
    expect(screen.queryByText(t.installFailed)).not.toBeInTheDocument();
  });

  it('저장 직후 렌더 전에도 설치 직전 확인이 새 미전송을 본다', async () => {
    let register: () => void = () => undefined;
    const native = vi.fn();
    renderScreen(
      fakeUpdater({
        install: vi.fn(async (_path: string, _onStatus: unknown, proceed?: () => boolean) => {
          await new Promise<void>((resolve) => {
            register = resolve;
          });
          if (proceed !== undefined && !proceed()) throw installCancelled();
          native();
        }),
      }),
    );

    fireEvent.click(screen.getByRole('button', { name: t.update }));
    await screen.findByText(t.installing);

    outbox.countNow = 1;
    await act(async () => {
      register();
      await new Promise((resolve) => setTimeout(resolve, 30));
    });

    expect(native).not.toHaveBeenCalled();
    expect(screen.queryByText(t.installFailed)).not.toBeInTheDocument();
  });

  it.each(['HASH_MISMATCH', 'SIZE_MISMATCH', 'HTTP_404'] as const)(
    '%s 로 실패하면 최신 릴리스를 다시 묻고 「다시 받기」는 새 릴리스로 받는다',
    async (code) => {
      const newer = sampleRelease({
        versionCode: 4,
        minRequiredVersionCode: 3,
        sha256: 'b'.repeat(64),
      });
      let asked = 0;
      const download = vi
        .fn<ReturnType<typeof fakeUpdater>['download']>()
        .mockRejectedValueOnce(downloadError(code))
        .mockResolvedValue({ path: '/cache/update.apk' });
      const updater = renderScreen(
        fakeUpdater({ download }),
        createStubFetch([
          {
            match: (request) => new URL(request.url).pathname === '/app/mobile-releases/latest',
            respond: () => {
              asked += 1;
              return jsonResponse(newer);
            },
          },
        ]),
      );

      fireEvent.click(screen.getByRole('button', { name: t.update }));
      fireEvent.click(await screen.findByRole('button', { name: t.retryDownload }));

      await waitFor(() => expect(updater.download).toHaveBeenCalledTimes(2));
      expect(asked).toBeGreaterThan(0);
      expect(download.mock.calls[0]?.[0]).toEqual(release);
      expect(download.mock.calls[1]?.[0]).toEqual(newer);
    },
  );

  it('다른 릴리스를 받는 중이라 BUSY 면 「다시 받기」를 보인다', async () => {
    renderScreen(fakeUpdater({ download: vi.fn(() => Promise.reject(downloadError('BUSY'))) }));

    fireEvent.click(screen.getByRole('button', { name: t.update }));

    expect(await screen.findByRole('button', { name: t.retryDownload })).toBeInTheDocument();
    expect(screen.queryByText(t.installing)).not.toBeInTheDocument();
  });

  it('미전송 건수를 아직 모르면 「업데이트」를 누를 수 없다', () => {
    outbox.countNow = null;
    outbox.loaded = true;
    outbox.unknown = true;

    renderScreen();

    expect(screen.getByRole('button', { name: t.update })).toBeDisabled();
  });
});
