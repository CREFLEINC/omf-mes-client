import { messages } from '@omf-mes/i18n';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLocation, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { fieldErrorResponseBody, loginFailureBody, sessionBody } from './fixtures';
import { SessionProvider, useSession } from '../../patterns/session';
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

describe('LoginScreen — 빈 칸이면 커서를 옮긴다', () => {
  const recordingFetch =
    (requests: string[]): StubFetch =>
    (request) => {
      requests.push(new URL(request.url).pathname);

      return Promise.resolve(jsonResponse(sessionBody()));
    };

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
});

describe('LoginScreen — 폼의 기본 제출', () => {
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

describe('LoginScreen — 실패를 어떻게 알리는가', () => {
  const failing = (status: number, body: unknown): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(body, { status }))]);

  it('401 본문의 서버 문구가 화면에 흘러나오지 않는다', async () => {
    const body = loginFailureBody();
    const { user } = renderScreen({ fetch: failing(401, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.credentials);
    expect(screen.queryByText(body.message)).toBeNull();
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
});

describe('LoginScreen — 실패를 세 갈래로만 말한다', () => {
  const failing = (status: number, body: unknown): StubFetch =>
    createStubFetch([sessionsRoute(() => jsonResponse(body, { status }))]);

  const attemptSettled = async (): Promise<void> => {
    await waitFor(() => {
      expect(submitButton()).toBeEnabled();
    });
  };

  it('400 본문의 서버 문구가 화면에 흘러나오지 않는다', async () => {
    const body = fieldErrorResponseBody('password');
    const { user } = renderScreen({ fetch: failing(400, body) });

    await fillCredentials(user);
    await user.click(submitButton());

    const banner = await screen.findByRole('alert');

    expect(banner).toHaveTextContent(t.banner.server);
    expect(screen.queryByText(body.errors[0]?.message ?? '')).toBeNull();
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
});
