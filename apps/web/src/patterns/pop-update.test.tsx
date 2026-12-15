import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, jsonResponse, renderWithProviders } from '../test/api-harness';
import { PopUpdateButton, isPopRelease } from './pop-update';

const t = messages.popChrome.update;

const RELEASE = {
  buildId: 'main-89abcdef-261215',
  versionName: '0.1.0',
  sha256: 'a'.repeat(64),
  sizeBytes: 104_857_600,
  publishedAt: '2026-12-15T01:00:00Z',
};

const installBridge = (buildId: string, install = vi.fn(async () => ({ ok: true }))) => {
  (globalThis as { pop?: unknown }).pop = {
    app: { buildId: async () => buildId },
    update: { install },
  };

  return install;
};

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
    });
    expect(await screen.findByText(t.started)).toBeVisible();
    expect(screen.getByRole('button', { name: t.confirm })).toBeDisabled();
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
