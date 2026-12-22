import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';

import { renderWithProviders } from '../../test/api-harness';
import {
  SYNTHETIC_SESSION,
  sessionUnavailableRoute,
  signedInRoute,
  signedOutRoute,
  withSessionStub,
} from '../../test/session-harness';
import { useApiClient } from '../api-context';
import { runRequest } from '../request';

import { SessionProvider, sessionKeys, useSession, type Session } from './session-context';

const sessionFixture = (overrides: Partial<Session> = {}): Session => ({
  ...SYNTHETIC_SESSION,
  departmentId: 8201,
  ...overrides,
});

const SessionProbe = () => {
  const { status, session } = useSession();

  return (
    <>
      <output data-testid="status">{status}</output>
      <output data-testid="session">{session === null ? '없음' : JSON.stringify(session)}</output>
    </>
  );
};

const SignInProbe = ({ session }: { session: Session }) => {
  const { signIn } = useSession();

  return (
    <button
      type="button"
      onClick={() => {
        signIn(session);
      }}
    >
      세션 담기
    </button>
  );
};

const SignOutProbe = () => {
  const { signOut } = useSession();

  return (
    <button type="button" onClick={signOut}>
      세션 비우기
    </button>
  );
};

const RetryProbe = () => {
  const { retryRestore } = useSession();

  return (
    <button type="button" onClick={retryRestore}>
      다시 물어보기
    </button>
  );
};

const BusinessQueryProbe = () => {
  const { client } = useApiClient();

  useQuery({
    queryKey: ['probe', 'items'],
    queryFn: () => runRequest(() => client.GET('/mdm/items', { params: { query: {} } })),
  });

  return null;
};

const status = (): string => screen.getByTestId('status').textContent ?? '';

const storedSession = (): Session | null => {
  const text = screen.getByTestId('session').textContent ?? '';

  return text === '없음' ? null : (JSON.parse(text) as Session);
};

describe('SessionProvider — 로그인 상태를 서버에 물어본다', () => {
  it('물어보는 동안에는 판정하지 않는다', () => {
    renderWithProviders(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
      { fetch: withSessionStub(signedInRoute()) },
    );

    expect(status()).toBe('restoring');
    expect(storedSession()).toBeNull();
  });

  it('서버가 세션을 주면 로그인된 것으로 판정한다', async () => {
    renderWithProviders(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
      { fetch: withSessionStub(signedInRoute(sessionFixture())) },
    );

    await waitFor(() => {
      expect(status()).toBe('authenticated');
    });
    expect(storedSession()).toEqual(sessionFixture());
  });

  it('401이면 로그인하지 않은 것으로 판정한다', async () => {
    renderWithProviders(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
      { fetch: withSessionStub(signedOutRoute()) },
    );

    await waitFor(() => {
      expect(status()).toBe('anonymous');
    });
    expect(storedSession()).toBeNull();
  });

  it('조회가 실패하면 「모른다」로 두고 미인증과 가른다', async () => {
    renderWithProviders(
      <SessionProvider>
        <SessionProbe />
      </SessionProvider>,
      { fetch: withSessionStub(sessionUnavailableRoute()) },
    );

    await waitFor(() => {
      expect(status()).toBe('unknown');
    });
    expect(status()).not.toBe('anonymous');
  });

  it('「모른다」에서 다시 물어보면 판정이 선다', async () => {
    const user = userEvent.setup();
    let answered = false;

    renderWithProviders(
      <SessionProvider>
        <SessionProbe />
        <RetryProbe />
      </SessionProvider>,
      {
        fetch: withSessionStub({
          match: (request) => new URL(request.url).pathname.endsWith('/app/sessions/current'),
          respond: () => {
            const route = answered ? signedInRoute(sessionFixture()) : sessionUnavailableRoute();
            answered = true;

            return route.respond(new Request('http://api.test/app/sessions/current'));
          },
        }),
      },
    );

    await waitFor(() => {
      expect(status()).toBe('unknown');
    });

    await user.click(screen.getByRole('button', { name: '다시 물어보기' }));

    await waitFor(() => {
      expect(status()).toBe('authenticated');
    });
  });
});

describe('SessionProvider — 담고 비운다', () => {
  const renderSeeded = () => {
    const user = userEvent.setup();

    renderWithProviders(
      <SessionProvider>
        <SignInProbe session={sessionFixture()} />
        <SignOutProbe />
        <SessionProbe />
      </SessionProvider>,
      { session: null },
    );

    return { user };
  };

  it('담은 세션을 그대로 돌려준다', async () => {
    const { user } = renderSeeded();

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(status()).toBe('authenticated');
    expect(storedSession()).toEqual(sessionFixture());
  });

  it('권한 범위를 그대로 안고 있다', async () => {
    const { user } = renderSeeded();

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(storedSession()?.scopes).toEqual(sessionFixture().scopes);
  });

  it('권한 범위에 사업부·공장 말고 다른 축이 없다', async () => {
    const { user } = renderSeeded();

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    const scopes = storedSession()?.scopes ?? [];

    expect(scopes.length).toBeGreaterThan(0);

    for (const scope of scopes) {
      expect(Object.keys(scope).sort()).toEqual(['businessUnitId', 'plantId']);
      expect(scope).not.toHaveProperty('corporationId');
      expect(scope).not.toHaveProperty('legalEntityId');
    }
  });

  it('비우면 미인증으로 돌아간다', async () => {
    const { user } = renderSeeded();

    await user.click(screen.getByRole('button', { name: '세션 담기' }));
    expect(status()).toBe('authenticated');

    await user.click(screen.getByRole('button', { name: '세션 비우기' }));

    expect(status()).toBe('anonymous');
    expect(storedSession()).toBeNull();
  });
});

describe('SessionProvider — 만료를 업무 조회에서 알아챈다', () => {
  it('다른 조회가 401을 받으면 미인증으로 돌아간다', async () => {
    renderWithProviders(
      <SessionProvider>
        <BusinessQueryProbe />
        <SessionProbe />
      </SessionProvider>,
      {
        session: sessionFixture(),
        fetch: withSessionStub({
          match: (request) => new URL(request.url).pathname.endsWith('/mdm/items'),
          respond: () =>
            new Response(JSON.stringify({ code: 'UNAUTHENTICATED' }), {
              status: 401,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      },
    );

    expect(status()).toBe('authenticated');

    await waitFor(() => {
      expect(status()).toBe('anonymous');
    });
  });

  it('다른 조회가 500을 받아도 로그인 상태를 유지한다', async () => {
    renderWithProviders(
      <SessionProvider>
        <BusinessQueryProbe />
        <SessionProbe />
      </SessionProvider>,
      {
        session: sessionFixture(),
        fetch: withSessionStub({
          match: (request) => new URL(request.url).pathname.endsWith('/mdm/items'),
          respond: () =>
            new Response(JSON.stringify({ code: 'SERVER_ERROR' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            }),
        }),
      },
    );

    await waitFor(() => {
      expect(screen.getByTestId('status')).toBeInTheDocument();
    });

    expect(status()).toBe('authenticated');
  });
});

describe('SessionProvider — 만료 뒤 다른 사람이 로그인한다', () => {
  const OTHER_USER = sessionFixture({
    userId: 8102,
    loginId: 'SYN-LOGIN-02',
    userName: '합성 사용자 나',
  });
  const BUSINESS_KEY = ['probe', 'cached-list'] as const;

  const PreviousUserProbe = () => {
    const { previousUserId } = useSession();

    return <output data-testid="previous">{previousUserId ?? '없음'}</output>;
  };

  const renderExpired = async (nextUser: Session) => {
    const user = userEvent.setup();
    const rendered = renderWithProviders(
      <SessionProvider>
        <SignInProbe session={nextUser} />
        <SessionProbe />
        <PreviousUserProbe />
      </SessionProvider>,
      { session: sessionFixture() },
    );

    rendered.queryClient.setQueryData(BUSINESS_KEY, ['앞사람이 본 행']);
    await waitFor(() => {
      expect(status()).toBe('authenticated');
    });

    act(() => {
      rendered.queryClient.setQueryData(['app', 'session', 'current'], null);
    });
    await waitFor(() => {
      expect(status()).toBe('anonymous');
    });

    return { user, queryClient: rendered.queryClient };
  };

  it('만료된 뒤에도 앞서 로그인해 있던 사람을 기억한다', async () => {
    await renderExpired(OTHER_USER);

    expect(screen.getByTestId('previous').textContent).toBe(String(SYNTHETIC_SESSION.userId));
  });

  it('다른 사람이 로그인하면 앞사람의 조회 캐시를 버린다', async () => {
    const { user, queryClient } = await renderExpired(OTHER_USER);

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(status()).toBe('authenticated');
    expect(queryClient.getQueryData(BUSINESS_KEY)).toBeUndefined();
    expect(screen.getByTestId('previous').textContent).toBe('8102');
  });

  it('같은 사람이 다시 로그인하면 캐시를 남긴다 — 하던 화면을 이어 본다', async () => {
    const { user, queryClient } = await renderExpired(sessionFixture());

    await user.click(screen.getByRole('button', { name: '세션 담기' }));

    expect(status()).toBe('authenticated');
    expect(queryClient.getQueryData(BUSINESS_KEY)).toEqual(['앞사람이 본 행']);
  });
});

describe('useSession', () => {
  it('프로바이더 밖에서 부르면 오류를 던진다', () => {
    expect(() => render(<SessionProbe />)).toThrow(/SessionProvider/);
  });
});

const RecheckProbe = () => {
  const queryClient = useQueryClient();
  const [done, setDone] = useState(false);

  return (
    <button
      type="button"
      onClick={() => {
        void queryClient
          .invalidateQueries({ queryKey: sessionKeys.current })
          .then(() => setDone(true));
      }}
    >
      {done ? '확인 끝' : '세션 다시 확인'}
    </button>
  );
};

describe('로그인한 뒤 세션을 다시 확인할 때', () => {
  it('다시 확인하지 못해도 보던 화면을 유지한다', async () => {
    const user = userEvent.setup();
    let route = signedInRoute();
    renderWithProviders(
      <SessionProvider>
        <SessionProbe />
        <RecheckProbe />
      </SessionProvider>,
      { fetch: withSessionStub({ ...route, respond: (request) => route.respond(request) }) },
    );
    await waitFor(() => {
      expect(status()).toBe('authenticated');
    });

    route = sessionUnavailableRoute();
    await user.click(screen.getByRole('button', { name: '세션 다시 확인' }));

    await screen.findByRole('button', { name: '확인 끝' });
    expect(status()).toBe('authenticated');
  });

  it('다시 확인했을 때 만료됐으면 미인증으로 돌아간다', async () => {
    const user = userEvent.setup();
    let route = signedInRoute();
    renderWithProviders(
      <SessionProvider>
        <SessionProbe />
        <RecheckProbe />
      </SessionProvider>,
      { fetch: withSessionStub({ ...route, respond: (request) => route.respond(request) }) },
    );
    await waitFor(() => {
      expect(status()).toBe('authenticated');
    });

    route = signedOutRoute();
    await user.click(screen.getByRole('button', { name: '세션 다시 확인' }));

    await waitFor(() => {
      expect(status()).toBe('anonymous');
    });
  });
});
