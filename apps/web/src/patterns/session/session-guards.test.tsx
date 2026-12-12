import { messages } from '@omf-mes/i18n';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Route, Routes, useLocation } from 'react-router';

import { renderWithProviders } from '../../test/api-harness';
import {
  SYNTHETIC_SESSION,
  sessionUnavailableRoute,
  signedInRoute,
  signedOutRoute,
  withSessionStub,
} from '../../test/session-harness';

import { readReturnPath } from './return-path';
import { SessionProvider, sessionKeys, useSession } from './session-context';
import { GuestOnly, RequireSession } from './session-guards';

const t = messages.session;

const PROTECTED_ROUTE = '/master-data/warehouse-location';
const LOGIN_ROUTE = '/login';
const PASSWORD_CHANGE_ROUTE = '/system/password-change';

const LocationProbe = () => {
  const location = useLocation();

  return (
    <>
      <output data-testid="location">{`${location.pathname}${location.search}`}</output>
      <output data-testid="from">{readReturnPath(location.state) ?? '없음'}</output>
      <output data-testid="from-user">{readCarriedUser(location.state)}</output>
    </>
  );
};

const readCarriedUser = (state: unknown): string => {
  const userId: unknown = (state as { userId?: unknown } | null)?.userId;

  return typeof userId === 'number' ? String(userId) : '없음';
};

const SignOutButton = () => {
  const { signOut } = useSession();

  return (
    <button type="button" onClick={signOut}>
      {t.actions.signOut}
    </button>
  );
};

const currentPath = (): string => screen.getByTestId('location').textContent ?? '';
const carriedFrom = (): string => screen.getByTestId('from').textContent ?? '';
const carriedUser = (): string => screen.getByTestId('from-user').textContent ?? '';

const renderGuardedApp = (
  route: string,
  fetch: ReturnType<typeof withSessionStub> | undefined,
  session?: Parameters<typeof renderWithProviders>[1] extends undefined ? never : null,
  routeState?: unknown,
) =>
  renderWithProviders(
    <SessionProvider>
      <Routes>
        <Route
          path={PROTECTED_ROUTE}
          element={
            <RequireSession>
              <h1>창고·Location</h1>
              <SignOutButton />
            </RequireSession>
          }
        />
        <Route
          path={LOGIN_ROUTE}
          element={
            <GuestOnly>
              <h1>로그인</h1>
            </GuestOnly>
          }
        />
      </Routes>
      <LocationProbe />
    </SessionProvider>,
    { route, fetch, session, routeState },
  );

describe('RequireSession — 로그인한 사람만 지나간다', () => {
  it('로그인했으면 화면을 그대로 세운다', async () => {
    renderGuardedApp(PROTECTED_ROUTE, withSessionStub(signedInRoute()));

    expect(await screen.findByRole('heading', { name: '창고·Location' })).toBeVisible();
    expect(currentPath()).toBe(PROTECTED_ROUTE);
  });

  it('판정을 기다리는 동안에는 화면을 그리지 않는다', () => {
    renderGuardedApp(PROTECTED_ROUTE, withSessionStub(signedInRoute()));

    expect(screen.queryByRole('heading', { name: '창고·Location' })).toBeNull();
    const notice = screen.getByText(t.restoring);

    expect(notice).toBeVisible();
    expect(notice).toHaveAttribute('role', 'status');
  });

  it('로그인하지 않았으면 로그인 화면으로 보낸다', async () => {
    renderGuardedApp(PROTECTED_ROUTE, withSessionStub(signedOutRoute()));

    await waitFor(() => {
      expect(currentPath()).toBe(LOGIN_ROUTE);
    });
    expect(screen.queryByRole('heading', { name: '창고·Location' })).toBeNull();
  });

  it('막힌 주소를 로그인 화면에 들려 보낸다', async () => {
    renderGuardedApp(PROTECTED_ROUTE, withSessionStub(signedOutRoute()));

    await waitFor(() => {
      expect(currentPath()).toBe(LOGIN_ROUTE);
    });
    expect(carriedFrom()).toBe(PROTECTED_ROUTE);
    expect(carriedUser()).toBe('없음');
  });

  it('만료되면 막힌 주소와 그 주소를 보던 사람을 함께 들려 보낸다', async () => {
    const { queryClient } = renderGuardedApp(PROTECTED_ROUTE, withSessionStub(signedInRoute()));

    expect(await screen.findByRole('heading', { name: '창고·Location' })).toBeVisible();

    act(() => {
      queryClient.setQueryData(sessionKeys.current, null);
    });

    await waitFor(() => {
      expect(currentPath()).toBe(LOGIN_ROUTE);
    });
    expect(carriedFrom()).toBe(PROTECTED_ROUTE);
    expect(carriedUser()).toBe(String(SYNTHETIC_SESSION.userId));
  });

  it('스스로 로그아웃하면 로그인 화면으로 가되 마지막 화면을 들려 보내지 않는다', async () => {
    const user = userEvent.setup();

    renderGuardedApp(PROTECTED_ROUTE, withSessionStub(signedInRoute()));

    await user.click(await screen.findByRole('button', { name: t.actions.signOut }));

    await waitFor(() => {
      expect(currentPath()).toBe(LOGIN_ROUTE);
    });
    expect(carriedFrom()).toBe('없음');
  });

  it('판정하지 못했으면 사유를 보이고 로그인 화면으로 보내지 않는다', async () => {
    renderGuardedApp(PROTECTED_ROUTE, withSessionStub(sessionUnavailableRoute()));

    expect(await screen.findByText(t.unknown.title)).toBeVisible();
    expect(currentPath()).toBe(PROTECTED_ROUTE);
    expect(screen.getByRole('button', { name: t.unknown.retry })).toBeEnabled();
  });

  it('「다시 시도」를 누르면 다시 물어보고 화면이 선다', async () => {
    const user = userEvent.setup();
    let answered = false;

    renderGuardedApp(
      PROTECTED_ROUTE,
      withSessionStub({
        match: (request) => new URL(request.url).pathname.endsWith('/app/sessions/current'),
        respond: (request) =>
          (answered ? signedInRoute() : sessionUnavailableRoute()).respond(request),
      }),
    );

    expect(await screen.findByText(t.unknown.title)).toBeVisible();

    answered = true;
    await user.click(screen.getByRole('button', { name: t.unknown.retry }));

    expect(await screen.findByRole('heading', { name: '창고·Location' })).toBeVisible();
  });
});

describe('GuestOnly — 로그인한 사람은 로그인 화면을 보지 않는다', () => {
  it('로그인하지 않았으면 로그인 화면을 세운다', async () => {
    renderGuardedApp(LOGIN_ROUTE, withSessionStub(signedOutRoute()));

    expect(await screen.findByRole('heading', { name: '로그인' })).toBeVisible();
    expect(currentPath()).toBe(LOGIN_ROUTE);
  });

  it('이미 로그인했으면 앱 안으로 돌려보낸다', async () => {
    renderGuardedApp(LOGIN_ROUTE, withSessionStub(signedInRoute(SYNTHETIC_SESSION)));

    await waitFor(() => {
      expect(currentPath()).not.toBe(LOGIN_ROUTE);
    });
    expect(screen.queryByRole('heading', { name: '로그인' })).toBeNull();
  });

  it('비밀번호를 바꿔야 하는 사람이면 비밀번호 변경으로 보낸다', async () => {
    renderGuardedApp(
      LOGIN_ROUTE,
      withSessionStub(signedInRoute({ ...SYNTHETIC_SESSION, mustChangePassword: true })),
    );

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
  });

  it('비밀번호를 바꿔야 하면 돌아갈 주소가 있어도 비밀번호 변경이 먼저다', async () => {
    renderGuardedApp(
      LOGIN_ROUTE,
      withSessionStub(signedInRoute({ ...SYNTHETIC_SESSION, mustChangePassword: true })),
      undefined,
      { from: PROTECTED_ROUTE, userId: SYNTHETIC_SESSION.userId },
    );

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
  });

  it('바꿀 필요가 없으면 첫 화면으로 돌려보낸다', async () => {
    renderGuardedApp(LOGIN_ROUTE, withSessionStub(signedInRoute(SYNTHETIC_SESSION)));

    await waitFor(() => {
      expect(currentPath()).toBe('/');
    });
  });

  it('바꿀 필요가 없고 같은 사람이 보던 주소가 있으면 그리로 돌려보낸다', async () => {
    renderGuardedApp(LOGIN_ROUTE, withSessionStub(signedInRoute(SYNTHETIC_SESSION)), undefined, {
      from: PROTECTED_ROUTE,
      userId: SYNTHETIC_SESSION.userId,
    });

    expect(await screen.findByRole('heading', { name: '창고·Location' })).toBeVisible();
    expect(currentPath()).toBe(PROTECTED_ROUTE);
  });

  it('다른 사람이 보던 주소면 첫 화면으로 돌려보낸다', async () => {
    renderGuardedApp(LOGIN_ROUTE, withSessionStub(signedInRoute(SYNTHETIC_SESSION)), undefined, {
      from: PROTECTED_ROUTE,
      userId: SYNTHETIC_SESSION.userId + 1,
    });

    await waitFor(() => {
      expect(currentPath()).toBe('/');
    });
  });

  it('판정하지 못했어도 로그인 화면은 연다', async () => {
    renderGuardedApp(LOGIN_ROUTE, withSessionStub(sessionUnavailableRoute()));

    expect(await screen.findByRole('heading', { name: '로그인' })).toBeVisible();
  });
});
