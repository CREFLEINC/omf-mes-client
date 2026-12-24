import { messages } from '@omf-mes/i18n';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
});
