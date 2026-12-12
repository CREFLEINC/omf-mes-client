import { messages } from '@omf-mes/i18n';
import { act, createEvent, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useLocation, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import {
  errorResponseBody,
  fieldErrorResponseBody,
  loginFailureBody,
  sessionBody,
} from './fixtures';
import { GuestOnly, SessionProvider, useSession, type Session } from '../../patterns/session';
import { LOGIN_ID_MAX_LENGTH } from './login-draft';
import { LoginScreen } from './screen';

const t = messages.login;

let signInFailure: Error | null = null;

vi.mock('../../patterns/session', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../patterns/session')>();

  return {
    ...actual,
    useSession: () => {
      const value = actual.useSession();

      return {
        ...value,
        signIn: (session: Parameters<typeof value.signIn>[0]) => {
          if (signInFailure !== null) throw signInFailure;

          value.signIn(session);
        },
      };
    },
  };
});

afterEach(() => {
  signInFailure = null;
});

const SYNTHETIC_LOGIN_ID = 'SYN-LOGIN-01';
const SYNTHETIC_PASSWORD = 'SYN-PW-VALUE-01';

const SESSIONS_PATH = '/app/sessions';
const LOGIN_ROUTE = '/login';
const HOME_ROUTE = '/';

const sessionsRoute = (respond: (request: Request) => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === SESSIONS_PATH,
  respond,
});

const LocationProbe = () => {
  const location = useLocation();

  return <output data-testid="location">{location.pathname}</output>;
};

const BackProbe = () => {
  const navigate = useNavigate();

  return (
    <button
      type="button"
      onClick={() => {
        void navigate(-1);
      }}
    >
      뒤로
    </button>
  );
};

const SessionProbe = () => {
  const { session } = useSession();

  return (
    <output data-testid="stored-session">
      {session === null ? '없음' : JSON.stringify(session)}
    </output>
  );
};

const storedSession = (): Session | null => {
  const text = screen.getByTestId('stored-session').textContent ?? '';

  return text === '없음' ? null : (JSON.parse(text) as Session);
};

interface RenderOptions {
  fetch?: StubFetch;
  probes?: boolean;
}

const renderScreen = (options: RenderOptions = {}) => {
  const user = userEvent.setup();
  const result = renderWithProviders(
    <SessionProvider>
      <LoginScreen />
      {options.probes === true && (
        <>
          <LocationProbe />
          <BackProbe />
        </>
      )}
      <SessionProbe />
    </SessionProvider>,
    { fetch: options.fetch, route: LOGIN_ROUTE, session: null },
  );

  return { user, ...result };
};

const loginIdBox = (): HTMLElement => screen.getByLabelText(t.fields.loginId);
const passwordBox = (): HTMLElement => screen.getByLabelText(t.fields.password);
const submitButton = (): HTMLElement => screen.getByRole('button', { name: t.actions.submit });
const currentPath = (): string => screen.getByTestId('location').textContent ?? '';

const fillCredentials = async (user: ReturnType<typeof userEvent.setup>): Promise<void> => {
  await user.type(loginIdBox(), SYNTHETIC_LOGIN_ID);
  await user.type(passwordBox(), SYNTHETIC_PASSWORD);
};

describe('LoginScreen — 셸 밖에 선다', () => {
  it('자기 본문을 렌더하고 사이드바를 두지 않는다', () => {
    renderScreen();

    expect(screen.getByRole('main')).toBeInTheDocument();
    expect(submitButton()).toBeInTheDocument();

    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('표제가 서고 그것이 본문의 이름이 된다', () => {
    renderScreen();

    expect(screen.getByRole('heading', { level: 1, name: t.title })).toBeInTheDocument();
    expect(screen.getByRole('main', { name: t.title })).toBeInTheDocument();
  });
});

describe('LoginScreen — 언어 선택', () => {
  it('언어 칸이 로그인 카드보다 앞에 선다', () => {
    renderScreen();

    const heading = screen.getByRole('heading', { level: 1, name: t.title });
    const localeBox = screen.getByRole('combobox', { name: '언어' });

    expect(localeBox.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('언어 칸이 폼 안에 서지 않는다', () => {
    renderScreen();

    const form = loginIdBox().closest('form');

    if (form === null) throw new Error('로그인 폼을 찾지 못했습니다');

    expect(within(form).queryByRole('combobox')).toBeNull();
  });
});

describe('LoginScreen — 입력 칸', () => {
  it('아이디와 비밀번호 칸을 각각 이름으로 찾을 수 있다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();
    expect(passwordBox()).toBeInTheDocument();
  });

  it('비밀번호 칸은 친 값을 가린다', () => {
    renderScreen();

    expect(passwordBox()).toHaveAttribute('type', 'password');
  });

  it('아이디 칸에 계약 상한이 걸려 있다', () => {
    renderScreen();

    expect(loginIdBox()).toHaveAttribute('maxlength', String(LOGIN_ID_MAX_LENGTH));
  });

  it('앞뒤 공백을 친 그대로 둔다', async () => {
    const { user } = renderScreen();

    await user.type(loginIdBox(), `  ${SYNTHETIC_LOGIN_ID}  `);
    await user.type(passwordBox(), `  ${SYNTHETIC_PASSWORD}  `);

    expect(loginIdBox()).toHaveValue(`  ${SYNTHETIC_LOGIN_ID}  `);
    expect(passwordBox()).toHaveValue(`  ${SYNTHETIC_PASSWORD}  `);
  });

  it('자격 입력임을 브라우저에 알린다', () => {
    renderScreen();

    expect(loginIdBox()).toHaveAttribute('autocomplete', 'username');
    expect(passwordBox()).toHaveAttribute('autocomplete', 'current-password');
  });
});

describe('LoginScreen — 빈 칸이면 커서를 옮긴다', () => {
  const recordingFetch =
    (requests: string[]): StubFetch =>
    (request) => {
      requests.push(new URL(request.url).pathname);

      return Promise.resolve(jsonResponse(sessionBody()));
    };

  it('들어오면 아이디 칸에 커서가 있다', () => {
    renderScreen();

    expect(loginIdBox()).toHaveFocus();
  });

  it('아무것도 치지 않아도 버튼이 열려 있고 사유 문장이 없다', () => {
    renderScreen();

    expect(submitButton()).toBeEnabled();
    expect(submitButton()).not.toHaveAttribute('aria-describedby');
  });

  it('빈 채로 누르면 요청 없이 아이디 칸으로 커서가 간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await user.click(submitButton());

    expect(loginIdBox()).toHaveFocus();
    expect(requests).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('아이디만 치고 누르면 요청 없이 비밀번호 칸으로 커서가 간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await user.type(loginIdBox(), SYNTHETIC_LOGIN_ID);
    await user.click(submitButton());

    expect(passwordBox()).toHaveFocus();
    expect(requests).toEqual([]);
  });

  it('아이디가 공백뿐이면 비밀번호를 채웠어도 아이디 칸으로 간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await user.type(loginIdBox(), '   ');
    await user.type(passwordBox(), SYNTHETIC_PASSWORD);
    await user.click(submitButton());

    expect(loginIdBox()).toHaveFocus();
    expect(requests).toEqual([]);
  });

  it('둘 다 채우고 누르면 요청이 나간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({ fetch: recordingFetch(requests) });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(requests).toEqual([SESSIONS_PATH]);
    });
  });
});

describe('LoginScreen — 비밀번호 칸을 돕는 것', () => {
  it('눈 단추를 누르면 친 값이 보이고 다시 누르면 가려진다', async () => {
    const { user } = renderScreen();

    await user.type(passwordBox(), SYNTHETIC_PASSWORD);
    await user.click(screen.getByRole('button', { name: t.actions.showPassword }));

    expect(passwordBox()).toHaveAttribute('type', 'text');
    expect(passwordBox()).toHaveValue(SYNTHETIC_PASSWORD);

    await user.click(screen.getByRole('button', { name: t.actions.hidePassword }));

    expect(passwordBox()).toHaveAttribute('type', 'password');
  });

  it('눈 단추는 폼을 보내지 않는다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({
      fetch: (request) => {
        requests.push(new URL(request.url).pathname);

        return Promise.resolve(jsonResponse(sessionBody()));
      },
    });

    await fillCredentials(user);
    await user.click(screen.getByRole('button', { name: t.actions.showPassword }));

    expect(requests).toEqual([]);
  });

  it('Caps Lock 이 켜진 채 치면 안내가 서고, 꺼지면 사라진다', () => {
    renderScreen();

    expect(screen.queryByText(t.hints.capsLock)).toBeNull();

    fireEvent.keyDown(passwordBox(), { key: 'A', modifierCapsLock: true });

    const hint = screen.getByText(t.hints.capsLock);
    const describedBy = passwordBox().getAttribute('aria-describedby') ?? '';
    const hintHolder = hint.closest('[id]');

    expect(hintHolder).not.toBeNull();
    expect(describedBy.split(' ')).toContain(hintHolder?.id);
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.keyUp(passwordBox(), { key: 'a', modifierCapsLock: false });

    expect(screen.queryByText(t.hints.capsLock)).toBeNull();
  });
});

describe('LoginScreen — 제품 이름과 버전', () => {
  it('카드 머리에 제품 이름이 선다', () => {
    renderScreen();

    expect(screen.getByText('SAMJINLND VINA MES')).toBeInTheDocument();
    expect(screen.getByText('관리웹')).toBeInTheDocument();
  });

  it('카드 아래에 버전이 선다', () => {
    renderScreen();

    expect(screen.getByText(messages.shellNav.version.dev)).toBeInTheDocument();
  });
});

describe('LoginScreen — 두지 않은 것', () => {
  it('「로그인 상태 유지」 컨트롤을 두지 않는다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();
    expect(passwordBox()).toBeInTheDocument();

    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByText(/로그인 상태 유지/)).toBeNull();
  });

  it('초기 비밀번호 안내를 두지 않는다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();
    expect(passwordBox()).toBeInTheDocument();

    expect(screen.queryByText(/초기 비밀번호/)).toBeNull();
  });

  it('입력 칸을 더 두지 않는다', () => {
    renderScreen();

    expect(loginIdBox()).toBeInTheDocument();

    expect(screen.queryAllByRole('textbox')).toHaveLength(1);
  });
});

describe('LoginScreen — 폼의 기본 제출', () => {
  it('기본 제출을 막는다', () => {
    renderScreen();

    const form = submitButton().closest('form');

    if (!(form instanceof HTMLFormElement)) {
      throw new Error('로그인 폼을 찾지 못했습니다');
    }

    const submitEvent = createEvent.submit(form);

    fireEvent(form, submitEvent);

    expect(submitEvent.defaultPrevented).toBe(true);
  });

  it('로그인 버튼이 폼의 제출 버튼이다', () => {
    renderScreen();

    expect(submitButton()).toHaveAttribute('type', 'submit');
  });

  it('빈 초안으로 폼을 제출하면 요청이 나가지 않고, 채운 뒤에는 나간다', async () => {
    const requests: string[] = [];
    const { user } = renderScreen({
      fetch: (request) => {
        requests.push(new URL(request.url).pathname);

        return Promise.resolve(jsonResponse(sessionBody()));
      },
    });

    const form = submitButton().closest('form');

    if (!(form instanceof HTMLFormElement)) {
      throw new Error('로그인 폼을 찾지 못했습니다');
    }

    fireEvent.submit(form);

    await fillCredentials(user);

    expect(requests).toEqual([]);

    fireEvent.submit(form);

    await waitFor(() => {
      expect(requests).toEqual([SESSIONS_PATH]);
    });
  });
});

describe('LoginScreen — 성공하면 관리웹으로 넘어간다', () => {
  it('200이면 관리웹 첫 화면으로 넘어가고 뒤로가기가 로그인으로 돌아오지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]),
      probes: true,
    });

    expect(currentPath()).toBe(LOGIN_ROUTE);

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    expect(currentPath()).not.toBe(LOGIN_ROUTE);
  });
});

describe('LoginScreen — 비밀번호를 바꿔야 하면 변경 화면으로 보낸다', () => {
  const PASSWORD_CHANGE_ROUTE = '/system/password-change';

  it('mustChangePassword 가 true 면 비밀번호 변경으로 넘어가고 뒤로가기가 로그인으로 돌아오지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword: true }))),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
    expect(storedSession()?.mustChangePassword).toBe(true);

    await user.click(screen.getByRole('button', { name: '뒤로' }));

    expect(currentPath()).not.toBe(LOGIN_ROUTE);
  });

  it('mustChangePassword 가 false 면 비밀번호 변경으로 보내지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword: false }))),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  it('만료 뒤 돌아갈 주소가 있어도 비밀번호 변경이 먼저다', async () => {
    const user = userEvent.setup();
    const { router } = renderWithProviders(
      <SessionProvider>
        <LoginScreen />
        <LocationProbe />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword: true }))),
        ]),
        route: LOGIN_ROUTE,
        session: null,
        dataRouter: true,
      },
    );

    await act(async () => {
      await router?.navigate(LOGIN_ROUTE, {
        replace: true,
        state: { from: '/system/users-roles', userId: sessionBody().userId },
      });
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
  });

  const renderGuardedLogin = (mustChangePassword: boolean, routeState?: unknown) =>
    renderWithProviders(
      <SessionProvider>
        <Routes>
          <Route
            path={LOGIN_ROUTE}
            element={
              <GuestOnly>
                <LoginScreen />
              </GuestOnly>
            }
          />
          <Route path="*" element={null} />
        </Routes>
        <LocationProbe />
      </SessionProvider>,
      {
        fetch: createStubFetch([
          sessionsRoute(() => jsonResponse(sessionBody({ mustChangePassword }))),
        ]),
        route: LOGIN_ROUTE,
        routeState,
        session: null,
        dataRouter: true,
      },
    );

  it('로그인 라우트 가드(GuestOnly) 아래에서도 true 면 비밀번호 변경에 머문다', async () => {
    const user = userEvent.setup();

    renderGuardedLogin(true);

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
    });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(currentPath()).toBe(PASSWORD_CHANGE_ROUTE);
  });

  it('로그인 라우트 가드(GuestOnly) 아래에서 false 면 지금처럼 첫 화면으로 간다', async () => {
    const user = userEvent.setup();

    renderGuardedLogin(false);

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });
});

describe('LoginScreen — 만료 뒤 누가 로그인하는가', () => {
  const BLOCKED_ROUTE = '/system/users-roles';

  const signInAfterExpiry = async (previousUserId: number | undefined) => {
    const user = userEvent.setup();
    const { router } = renderWithProviders(
      <SessionProvider>
        <LoginScreen />
        <LocationProbe />
      </SessionProvider>,
      {
        fetch: createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]),
        route: LOGIN_ROUTE,
        session: null,
        dataRouter: true,
      },
    );

    await act(async () => {
      await router?.navigate(LOGIN_ROUTE, {
        replace: true,
        state: {
          from: BLOCKED_ROUTE,
          ...(previousUserId === undefined ? {} : { userId: previousUserId }),
        },
      });
    });

    await fillCredentials(user);
    await user.click(submitButton());
  };

  it('같은 사람이 로그인하면 하던 화면으로 돌아간다', async () => {
    await signInAfterExpiry(sessionBody().userId);

    await waitFor(() => {
      expect(currentPath()).toBe(BLOCKED_ROUTE);
    });
  });

  it('다른 사람이 로그인하면 첫 화면으로 간다', async () => {
    await signInAfterExpiry(sessionBody().userId + 1);

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  it('보던 사람을 모르면 막힌 주소로 간다 — 즐겨찾기로 처음 연 경우다', async () => {
    await signInAfterExpiry(undefined);

    await waitFor(() => {
      expect(currentPath()).toBe(BLOCKED_ROUTE);
    });
  });
});

describe('LoginScreen — 실패를 어떻게 알리는가', () => {
  const failing = (status: number, body: unknown): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(body, { status }))]);

  it('401이면 로그인 정보 오류가 화면 수준 배너로 뜬다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentialsTitle);
    expect(banner).toHaveTextContent(t.banner.credentials);
  });

  it('401 본문의 서버 문구가 화면에 흘러나오지 않는다', async () => {
    const body = loginFailureBody();
    const { user } = renderScreen({ fetch: failing(401, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentials);
    expect(screen.queryByText(body.message)).toBeNull();
  });

  it('401에 아이디·비밀번호 칸의 인라인 오류가 붙지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());

    await screen.findByRole('alert');

    expect(loginIdBox()).not.toHaveAttribute('aria-invalid');
    expect(passwordBox()).not.toHaveAttribute('aria-invalid');
    expect(loginIdBox()).not.toHaveAccessibleDescription(t.banner.credentials);
    expect(passwordBox()).not.toHaveAccessibleDescription(t.banner.credentials);
  });

  it.each([
    ['아이디', (): HTMLElement => loginIdBox()],
    ['비밀번호', (): HTMLElement => passwordBox()],
  ])('%s를 고치면 실패 배너가 걷힌다', async (_label, box) => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await user.type(box(), 'X');

    expect(screen.queryByText(t.banner.credentials)).toBeNull();
  });
});

describe('LoginScreen — 보내는 동안과 그 뒤', () => {
  it('실패한 뒤 다시 눌러 성공할 수 있다', async () => {
    let calls = 0;
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => {
          calls += 1;

          return calls === 1
            ? jsonResponse(loginFailureBody(), { status: 401 })
            : jsonResponse(sessionBody());
        }),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });

    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    expect(calls).toBe(2);
    expect(screen.queryByText(t.banner.credentials)).toBeNull();
  });

  it('나가는 동안 버튼이 잠기고 그 사유가 보인다', async () => {
    let release = (): void => {
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const { user } = renderScreen({
      fetch: async (request) => {
        await gate;

        return stub(request);
      },
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    const reason = screen.getByText(t.actionReasons.submitting);

    expect(submitButton()).toHaveAttribute('aria-describedby', reason.id);

    release();

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  it('나가는 중에 값을 고쳐도 성공 이동이 그대로 일어난다', async () => {
    let release = (): void => {
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const { user } = renderScreen({
      fetch: async (request) => {
        await gate;

        return stub(request);
      },
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    await user.type(loginIdBox(), 'X');

    release();

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });
  });

  it('나가는 중에 값을 고쳐도 도착한 401의 배너는 선다', async () => {
    let release = (): void => {
    };
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const stub = createStubFetch([
      sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
    ]);
    const { user } = renderScreen({
      fetch: async (request) => {
        await gate;

        return stub(request);
      },
    });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(submitButton()).toBeDisabled();
    });

    await user.type(passwordBox(), 'X');

    expect(submitButton()).toBeDisabled();

    release();

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentials);
  });
});

describe('LoginScreen — 보안 컨텍스트가 아니어도 로그인이 나간다', () => {
  const withoutRandomUuid = (): void => {
    vi.spyOn(crypto, 'randomUUID').mockReturnValue(
      undefined as unknown as ReturnType<Crypto['randomUUID']>,
    );
    Reflect.set(crypto, 'randomUUID', undefined);
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('crypto.randomUUID가 없어도 요청이 나가고 성공하면 넘어간다', async () => {
    withoutRandomUuid();

    const sent: string[] = [];
    const stub = createStubFetch([
      {
        match: (request) => new URL(request.url).pathname === SESSIONS_PATH,
        respond: (request) => {
          sent.push(request.headers.get('Idempotency-Key') ?? '');

          return jsonResponse(sessionBody());
        },
      },
    ]);
    const { user } = renderScreen({ fetch: stub, probes: true });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toBe('');
  });

  it('crypto.randomUUID가 없어도 401이면 로그인 정보 오류가 뜬다', async () => {
    withoutRandomUuid();

    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
      ]),
    });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentials);
  });
});

describe('LoginScreen — 실패를 세 갈래로만 말한다', () => {
  const failing = (status: number, body: unknown): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(body, { status }))]);

  const attemptSettled = async (): Promise<void> => {
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  };

  it.each([
    ['검증 실패', 400, fieldErrorResponseBody()],
    ['없어진 잠김 응답', 423, errorResponseBody()],
    ['서버 장애', 500, null],
  ])('%s는 서버 오류로 말한다', async (_label, status, body) => {
    const { user } = renderScreen({ fetch: failing(status, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.serverTitle);
    expect(banner).toHaveTextContent(t.banner.server);

    expect(screen.queryByText(t.banner.credentials)).toBeNull();
  });

  it('서버 오류 배너에 상태 코드가 새지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(500, null) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.server);
    expect(banner.textContent).not.toContain('500');
  });

  it('400 본문의 서버 문구가 화면에 흘러나오지 않는다', async () => {
    const body = fieldErrorResponseBody('password');
    const { user } = renderScreen({ fetch: failing(400, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.server);
    expect(screen.queryByText(body.errors[0]?.message ?? '')).toBeNull();
  });

  it('400이 칸을 지목해도 그 칸에 인라인 오류가 붙지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(400, fieldErrorResponseBody('password')) });

    await fillCredentials(user);
    await user.click(submitButton());

    await screen.findByRole('alert');

    expect(passwordBox()).not.toHaveAttribute('aria-invalid');
    expect(loginIdBox()).not.toHaveAttribute('aria-invalid');
  });

  it('401에는 「다시 시도」가 서지 않는다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());

    await screen.findByRole('alert');

    expect(screen.queryByRole('button', { name: messages.common.retry })).toBeNull();
  });

  it('응답이 없으면 서버 오류 배너가 뜨고, 「다시 시도」를 누르면 요청이 다시 나간다', async () => {
    let calls = 0;
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const { user } = renderScreen({
      fetch: (request) => {
        calls += 1;

        return calls === 1 ? Promise.reject(new Error('연결할 수 없습니다')) : stub(request);
      },
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.server);

    await user.click(screen.getByRole('button', { name: messages.common.retry }));

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    expect(calls).toBe(2);
  });

  it.each([
    ['로그인 정보 오류', 401, loginFailureBody()],
    ['서버 오류', 500, null],
  ])('%s 배너도 값을 고치면 걷힌다', async (_label, status, body) => {
    const { user } = renderScreen({ fetch: failing(status, body) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await user.type(passwordBox(), 'X');

    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('배너가 한 자리에만 선다', async () => {
    const { user } = renderScreen({ fetch: failing(401, loginFailureBody()) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  it('실패한 뒤 버튼이 다시 열린다', async () => {
    const { user } = renderScreen({ fetch: failing(400, errorResponseBody()) });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    await attemptSettled();
  });
});

describe('LoginScreen — 성공하면 세션을 담는다', () => {
  const succeeding = (session = sessionBody()): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(session))]);

  it('200이면 응답의 세션이 그대로 담긴다', async () => {
    const session = sessionBody();
    const { user } = renderScreen({ fetch: succeeding(session), probes: true });

    expect(storedSession()).toBeNull();

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(currentPath()).toBe(HOME_ROUTE);
    });

    expect(storedSession()).toEqual(session);
  });

  it('담긴 권한 범위에 사업부·공장 말고 다른 축이 없다', async () => {
    const { user } = renderScreen({ fetch: succeeding(), probes: true });

    await fillCredentials(user);
    await user.click(submitButton());

    await waitFor(() => {
      expect(storedSession()).not.toBeNull();
    });

    const scopes = storedSession()?.scopes ?? [];

    expect(scopes.length).toBeGreaterThan(0);

    for (const scope of scopes) {
      expect(Object.keys(scope).sort()).toEqual(['businessUnitId', 'plantId']);
      expect(scope).not.toHaveProperty('corporationId');
      expect(scope).not.toHaveProperty('legalEntityId');
    }
  });

  it('401이면 세션을 담지 않는다', async () => {
    const { user } = renderScreen({
      fetch: createStubFetch([
        sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
      ]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());
    await screen.findByRole('alert');

    expect(storedSession()).toBeNull();
    expect(currentPath()).toBe(LOGIN_ROUTE);
  });
});

describe('LoginScreen — 담고 나서 넘어간다', () => {
  it('세션 담기가 실패하면 넘어가지 않고 실패가 그 자리에 선다', async () => {
    signInFailure = new Error('세션을 담지 못했습니다');

    const { user } = renderScreen({
      fetch: createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]),
      probes: true,
    });

    await fillCredentials(user);
    await user.click(submitButton());

    expect(await screen.findByRole('alert')).toBeInTheDocument();

    expect(currentPath()).toBe(LOGIN_ROUTE);
    expect(storedSession()).toBeNull();
  });
});
