import { messages } from '@omf-mes/i18n';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PopVersionTag } from '../../patterns/pop-update';
import { createStubFetch, jsonResponse, renderWithProviders } from '../../test/api-harness';
import { VersionSection } from './version-section';

const t = messages.popChrome.update;

const CURRENT = 'main-01234567-261201';

const RELEASE = {
  buildId: 'main-89abcdef-261215',
  versionName: '1.1',
  sha256: 'a'.repeat(64),
  sizeBytes: 104_857_600,
  publishedAt: '2026-12-15T01:00:00Z',
};

const installBridge = (buildId: string, versionName = '1.0') => {
  const install = vi.fn(async () => ({ ok: true }));

  (globalThis as { pop?: unknown }).pop = {
    app: { buildId: async () => buildId, versionName: async () => versionName },
    update: { install },
  };

  return install;
};

const setup = (
  answers: { status: number; body: unknown }[],
  { enabled = true }: { enabled?: boolean } = {},
) => {
  const lookups: Request[] = [];

  renderWithProviders(<VersionSection enabled={enabled} />, {
    fetch: createStubFetch([
      {
        match: (request) => new URL(request.url).pathname.endsWith('/app/pop-releases/latest'),
        respond: (request) => {
          const answer = answers[Math.min(lookups.length, answers.length - 1)] ?? {
            status: 404,
            body: {},
          };
          lookups.push(request);

          return jsonResponse(answer.body, { status: answer.status });
        },
      },
    ]),
  });

  return { lookups };
};

afterEach(() => {
  delete (globalThis as { pop?: unknown }).pop;
});

describe('VersionSection', () => {
  it('지금 버전을 「v1.0」으로 보이고 [업데이트 확인]으로 바로 다시 묻는다', async () => {
    const user = userEvent.setup();
    installBridge(CURRENT);
    const { lookups } = setup([
      { status: 404, body: { code: 'POP_RELEASE_NOT_FOUND' } },
      { status: 200, body: RELEASE },
    ]);

    expect(await screen.findByText(t.version('1.0'))).toBeVisible();
    expect(await screen.findByText(CURRENT)).toBeVisible();
    expect(await screen.findByText(t.status.none)).toBeVisible();
    expect(screen.queryByRole('button', { name: t.install })).toBeNull();

    await user.click(screen.getByRole('button', { name: t.check }));

    expect(
      await screen.findByText(t.status.available(RELEASE.versionName, RELEASE.buildId)),
    ).toBeVisible();
    expect(lookups).toHaveLength(2);
    expect(screen.getByRole('button', { name: t.install })).toBeEnabled();
  });

  it('같은 판이면 최신이라고 알린다', async () => {
    installBridge(RELEASE.buildId);
    setup([{ status: 200, body: RELEASE }]);

    expect(await screen.findByText(t.status.latest)).toBeVisible();
  });

  it('확인에 실패하면 까닭을 알린다', async () => {
    installBridge(CURRENT);
    setup([{ status: 503, body: {} }]);

    expect(await screen.findByText(t.status.failed)).toBeVisible();
  });

  it('[설치]는 확인 창을 거쳐 셸에 맡긴다', async () => {
    const user = userEvent.setup();
    const install = installBridge(CURRENT);
    setup([{ status: 200, body: RELEASE }]);

    await user.click(await screen.findByRole('button', { name: t.install }));
    const dialog = screen.getByRole('dialog', { name: t.title });
    await user.click(within(dialog).getByRole('button', { name: t.confirm }));

    expect(install).toHaveBeenCalledWith({
      buildId: RELEASE.buildId,
      sha256: RELEASE.sha256,
      sizeBytes: RELEASE.sizeBytes,
      locale: 'ko',
    });
  });

  it('개발 실행이면 묻지 않고 단추를 막는다', async () => {
    installBridge('');
    const dev = setup([{ status: 200, body: RELEASE }]);

    expect(await screen.findByText(t.status.dev)).toBeVisible();
    expect(screen.getByRole('button', { name: t.check })).toBeDisabled();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(dev.lookups).toHaveLength(0);
  });

  it('단말 미등록이면 등록 뒤 확인할 수 있다고 알린다', async () => {
    installBridge(CURRENT);
    const { lookups } = setup([{ status: 200, body: RELEASE }], { enabled: false });

    expect(await screen.findByText(t.status.unregistered)).toBeVisible();
    expect(screen.getByRole('button', { name: t.check })).toBeDisabled();
    expect(lookups).toHaveLength(0);
  });

  it('셸 밖(브라우저)에서는 칸을 그리지 않는다', () => {
    setup([{ status: 200, body: RELEASE }]);

    expect(screen.queryByText(t.versionTitle)).toBeNull();
  });
});

describe('PopVersionTag', () => {
  it('머리 줄에 「v1.0」을 보인다', async () => {
    installBridge(CURRENT);
    renderWithProviders(<PopVersionTag />, { fetch: createStubFetch([]) });

    expect(await screen.findByText(t.version('1.0'))).toBeVisible();
    expect(screen.queryByText(CURRENT)).toBeNull();
  });

  it('셸이 이름을 주지 않으면 아무것도 보이지 않는다', async () => {
    installBridge(CURRENT, '');
    const { container } = renderWithProviders(<PopVersionTag />, { fetch: createStubFetch([]) });

    await waitFor(() => {
      expect(container.querySelector('.pop-nav-top__version')).toBeNull();
    });
  });
});
