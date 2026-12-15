import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { POP_UPDATE_LATE_MS, PopUpdateButton, isPopRelease } from './pop-update';

const t = messages.popChrome.update;

const RELEASE = {
  buildId: 'main-89abcdef-261215',
  versionName: '0.1.0',
  sha256: 'a'.repeat(64),
  sizeBytes: 104_857_600,
  publishedAt: '2026-12-15T01:00:00Z',
};

const installBridge = (
  buildId: string,
  install = vi.fn(async () => ({ ok: true })),
  versionName?: string,
) => {
  (globalThis as { pop?: unknown }).pop = {
    app: {
      buildId: async () => buildId,
      ...(versionName === undefined ? {} : { versionName: async () => versionName }),
    },
    update: { install },
  };

  return install;
};

const restartText = (parts: { before: string; time: string; after: string }): string =>
  `${parts.before}${parts.time}${parts.after}`;

const setup = (options: { status?: number; body?: unknown; enabled?: boolean } = {}) => {
  const lookups: Request[] = [];

  renderWithProviders(<PopUpdateButton enabled={options.enabled ?? true} />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname.endsWith('/app/pop-releases/latest'),
        respond: (request) => {
          lookups.push(request);

          return jsonResponse(options.body ?? RELEASE, { status: options.status ?? 200 });
        },
      },
    ]),
  });

  return { lookups };
};

afterEach(() => {
  delete (globalThis as { pop?: unknown }).pop;
});

describe('isPopRelease', () => {
  it('서버 꼴의 판 정보만 받는다', () => {
    expect(isPopRelease(RELEASE)).toBe(true);
    expect(isPopRelease({ ...RELEASE, sha256: 'A'.repeat(64) })).toBe(false);
    expect(isPopRelease({ ...RELEASE, buildId: '' })).toBe(false);
    expect(isPopRelease({ ...RELEASE, sizeBytes: 0 })).toBe(false);
  });
});

describe('PopUpdateButton', () => {
  it('서버 판의 buildId 가 자기 것과 다르면 「새 버전」 단추를 띄운다', async () => {
    installBridge('main-01234567-261201');
    setup();

    expect(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') })).toBeVisible();
  });

  it('같은 판이면 단추를 띄우지 않는다', async () => {
    installBridge(RELEASE.buildId);
    const { lookups } = setup();

    await waitFor(() => {
      expect(lookups).toHaveLength(1);
    });
    expect(screen.queryByRole('button', { name: t.buttonLabel('0.1.0') })).toBeNull();
  });

  it('게시된 판이 없으면(404) 단추를 띄우지 않는다', async () => {
    installBridge('main-01234567-261201');
    const { lookups } = setup({ status: 404, body: { code: 'POP_RELEASE_NOT_FOUND' } });

    await waitFor(() => {
      expect(lookups).toHaveLength(1);
    });
    expect(screen.queryByRole('button', { name: t.buttonLabel('0.1.0') })).toBeNull();
  });

  it('개발 빌드(buildId 없음)면 묻지 않는다', async () => {
    installBridge('');
    const first = setup();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(first.lookups).toHaveLength(0);
  });

  it('단말 미등록이면 묻지 않는다', async () => {
    installBridge('main-01234567-261201');
    const { lookups } = setup({ enabled: false });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(lookups).toHaveLength(0);
  });

  it('확인 창에서 [설치]를 눌러야 셸에 설치를 맡긴다', async () => {
    const user = userEvent.setup();
    const install = installBridge('main-01234567-261201');
    setup();

    await user.click(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') }));
    expect(screen.getByRole('dialog', { name: t.title })).toBeVisible();
    expect(install).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: t.confirm }));

    expect(install).toHaveBeenCalledWith({
      buildId: RELEASE.buildId,
      sha256: RELEASE.sha256,
      sizeBytes: RELEASE.sizeBytes,
      locale: 'ko',
    });
    expect(await screen.findByText(t.started)).toBeVisible();
    expect(screen.queryByRole('dialog', { name: t.title })).toBeNull();
    expect(screen.queryByRole('button', { name: t.confirm })).toBeNull();
  });

  it('확인 창은 지금 버전과 새 버전, 수십 초 동안 꺼진다는 것을 먼저 알린다', async () => {
    const user = userEvent.setup();
    installBridge('main-01234567-261201', undefined, '1.5');
    setup();

    await user.click(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') }));
    const dialog = screen.getByRole('dialog', { name: t.title });

    expect(dialog).toHaveTextContent(`${t.version('1.5')}→${t.version('0.1.0')}`);
    expect(dialog).toHaveTextContent(restartText(t.restart));
    expect(screen.getByRole('list', { name: t.stripLabel })).toHaveTextContent(t.strip.offTime);
  });

  it('설치를 누르면 화면 전체가 설치 화면으로 바뀌고 꺼지는 시간을 크게 보인다', async () => {
    const user = userEvent.setup();
    installBridge(
      'main-01234567-261201',
      vi.fn(() => new Promise<{ ok: true }>(() => undefined)),
    );
    setup();

    await user.click(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') }));
    await user.click(screen.getByRole('button', { name: t.confirm }));

    const installScreen = screen.getByRole('dialog', { name: t.screenTitle('0.1.0') });
    expect(installScreen).toHaveTextContent(restartText(t.screenRestart));
    expect(installScreen).toHaveTextContent(t.keepPower);
    expect(within(installScreen).getByText(t.steps.download).closest('li')).toHaveAttribute(
      'aria-current',
      'step',
    );
  });

  it('관리자 확인을 거절하면 까닭을 알리고 다시 시도할 수 있다', async () => {
    const user = userEvent.setup();
    const install = installBridge(
      'main-01234567-261201',
      vi.fn(async () => ({ ok: false, reason: 'not-started' })),
    );
    setup();

    await user.click(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') }));
    await user.click(screen.getByRole('button', { name: t.confirm }));

    expect(await screen.findByRole('alert')).toHaveTextContent(t.failed['not-started']);
    await user.click(screen.getByRole('button', { name: t.retry }));
    expect(install).toHaveBeenCalledTimes(2);
  });

  it('[취소]로 창을 닫으면 설치하지 않는다', async () => {
    const user = userEvent.setup();
    const install = installBridge('main-01234567-261201');
    setup();

    await user.click(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') }));
    await user.click(screen.getByRole('button', { name: t.cancel }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(install).not.toHaveBeenCalled();
  });
});

describe('설치 파일 받기 진행 막대', () => {
  it('셸이 알린 받은 양을 막대와 퍼센트로 보이고, 다 받으면 관리자 확인을 안내한다', async () => {
    const user = userEvent.setup();
    let notify: (progress: { received: number; total: number }) => void = () => undefined;
    let finish: (outcome: { ok: true }) => void = () => undefined;
    const unsubscribe = vi.fn();
    (globalThis as { pop?: unknown }).pop = {
      app: { buildId: async () => 'main-01234567-261201' },
      update: {
        install: () =>
          new Promise<{ ok: true }>((resolve) => {
            finish = resolve;
          }),
        onProgress: (listener: typeof notify) => {
          notify = listener;

          return unsubscribe;
        },
      },
    };
    setup();

    await user.click(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') }));
    await user.click(screen.getByRole('button', { name: t.confirm }));

    expect(await screen.findByText(t.downloading)).toBeVisible();
    expect(screen.getByRole('progressbar')).toBeVisible();

    act(() => {
      notify({ received: 52_428_800, total: RELEASE.sizeBytes });
    });
    expect(screen.getByText(t.progress(50, '50.0', '100.0'))).toBeVisible();

    act(() => {
      notify({ received: RELEASE.sizeBytes, total: RELEASE.sizeBytes });
    });
    expect(screen.getByText(t.waitingAdmin)).toBeVisible();
    expect(screen.getByText(t.progress(100, '100.0', '100.0'))).toBeVisible();

    act(() => {
      finish({ ok: true });
    });
    expect(await screen.findByText(t.started)).toBeVisible();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});

describe('설치 시작 뒤 POP 이 꺼지지 않을 때', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('1분이 지나도 남아 있으면 관리자에게 알리라고 하고 닫을 수 있게 한다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    installBridge('main-01234567-261201');
    setup();

    await user.click(await screen.findByRole('button', { name: t.buttonLabel('0.1.0') }));
    await user.click(screen.getByRole('button', { name: t.confirm }));
    expect(await screen.findByText(t.started)).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(POP_UPDATE_LATE_MS);
    });

    expect(screen.getByRole('alert')).toHaveTextContent(t.late);
    await user.click(screen.getByRole('button', { name: t.close }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
