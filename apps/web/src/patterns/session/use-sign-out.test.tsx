import { messages } from '@omf-mes/i18n';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createStubFetch, renderWithProviders, type StubRoute } from '../../test/api-harness';
import { withoutRandomUuid } from '../../test/insecure-context';
import { SYNTHETIC_SESSION, signOutRoute } from '../../test/session-harness';

import { SessionProvider, useSession } from './session-context';
import { useSignOut } from './use-sign-out';

const t = messages.session;

const SignOutProbe = () => {
  const { status } = useSession();
  const { signOut, isSigningOut } = useSignOut();

  return (
    <>
      <output data-testid="status">{status}</output>
      <button type="button" onClick={signOut} disabled={isSigningOut}>
        {t.actions.signOut}
      </button>
    </>
  );
};

const status = (): string => screen.getByTestId('status').textContent ?? '';
const signOutButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.signOut });

const renderSignOut = (routes: StubRoute[]) => {
  const user = userEvent.setup();
  const result = renderWithProviders(
    <SessionProvider>
      <SignOutProbe />
    </SessionProvider>,
    { session: SYNTHETIC_SESSION, fetch: createStubFetch(routes) },
  );

  return { user, ...result };
};

describe('useSignOut — 서버 세션을 끊는다', () => {
  it('성공하면 미인증으로 돌아간다', async () => {
    const { user } = renderSignOut([signOutRoute()]);

    expect(status()).toBe('authenticated');

    await user.click(signOutButton());

    await waitFor(() => {
      expect(status()).toBe('anonymous');
    });
  });

  it('멱등 키를 실어 보낸다', async () => {
    const sent: Request[] = [];
    const { user } = renderSignOut([
      {
        match: (request) => request.method === 'DELETE',
        respond: (request) => {
          sent.push(request);

          return new Response(null, { status: 204 });
        },
      },
    ]);

    await user.click(signOutButton());

    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
  });

  it('다른 조회의 캐시를 버린다', async () => {
    const { user, queryClient } = renderSignOut([signOutRoute()]);

    queryClient.setQueryData(['probe', 'items'], ['앞사람이 보던 목록']);

    await user.click(signOutButton());

    await waitFor(() => {
      expect(status()).toBe('anonymous');
    });
    expect(queryClient.getQueryData(['probe', 'items'])).toBeUndefined();
  });

  it('실패하면 로그인 상태를 유지하고 실패를 말한다', async () => {
    const { user } = renderSignOut([signOutRoute(500)]);

    await user.click(signOutButton());

    expect(await screen.findByText(t.signOutFailure.title)).toBeVisible();
    expect(screen.getByText(t.signOutFailure.body)).toBeVisible();
    expect(status()).toBe('authenticated');
  });

  it('실패해도 다른 조회의 캐시를 버리지 않는다', async () => {
    const { user, queryClient } = renderSignOut([signOutRoute(500)]);

    queryClient.setQueryData(['probe', 'items'], ['아직 이 사람 것이다']);

    await user.click(signOutButton());

    await screen.findByText(t.signOutFailure.title);

    expect(queryClient.getQueryData(['probe', 'items'])).toEqual(['아직 이 사람 것이다']);
  });

  it('나가는 중에는 다시 누르지 못한다', async () => {
    const sent: Request[] = [];
    let release: (() => void) | undefined;
    const { user } = renderSignOut([
      {
        match: (request) => request.method === 'DELETE',
        respond: (request) => {
          sent.push(request);

          return new Promise<Response>((resolve) => {
            release = () => {
              resolve(new Response(null, { status: 204 }));
            };
          });
        },
      },
    ]);

    await user.click(signOutButton());

    await waitFor(() => {
      expect(signOutButton()).toBeDisabled();
    });
    expect(sent).toHaveLength(1);

    release?.();
  });
});

describe('useSignOut — 평문 HTTP 배포본', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('crypto.randomUUID가 없어도 요청이 나가고 미인증으로 돌아간다', async () => {
    withoutRandomUuid();

    const sent: Request[] = [];
    const { user } = renderSignOut([
      {
        match: (request) => request.method === 'DELETE',
        respond: (request) => {
          sent.push(request);

          return new Response(null, { status: 204 });
        },
      },
    ]);

    await user.click(signOutButton());

    await waitFor(() => {
      expect(status()).toBe('anonymous');
    });
    expect(sent[0]?.headers.get('Idempotency-Key')).toMatch(/[0-9a-f-]{36}/);
  });
});
