import { AlertBanner } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery, type QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useNavigate } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useApiClient } from '../patterns/api-context';
import type { InstallStatus } from '../patterns/app-update/native';
import { mobileReleaseKey } from '../patterns/app-update/use-app-update';
import { FailureBanner } from '../patterns/failure-banner';
import { deviceTokenKey, useLoadFailure } from '../patterns/load-failure';
import { LocalNetworkProvider, type LocalNetworkAccess } from '../patterns/local-network';
import { rememberPlant } from '../patterns/plant';
import { runRequest } from '../patterns/request';
import {
  createStubFetch,
  createTestQueryClient,
  jsonResponse,
  renderWithProviders,
} from '../test/api-harness';
import { fakeUpdater, sampleRelease } from '../test/app-updater-fake';
import { useHomeShortcutOnce } from '../patterns/use-home-shortcut';
import { WorkerSignInScreen } from '../screens/device-registration/sign-in';
import { ShellGate } from './shell-gate';

const store = vi.hoisted(() => new Map<string, string>());

vi.mock('../patterns/local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
  writeLocal: (key: string, value: string) => {
    store.set(key, value);
    return Promise.resolve();
  },
  removeLocal: (key: string) => {
    store.delete(key);
    return Promise.resolve();
  },
}));

const keystore = vi.hoisted(() => ({ token: null as string | null }));

vi.mock('../patterns/device-token', () => ({
  readDeviceToken: () => Promise.resolve(keystore.token),
  writeDeviceToken: (value: string) => {
    keystore.token = value;
    return Promise.resolve();
  },
  clearDeviceToken: () => {
    keystore.token = null;
    return Promise.resolve();
  },
  currentDeviceToken: () => keystore.token,
}));

const homeShortcut = vi.hoisted(() => ({ ask: vi.fn(() => Promise.resolve()) }));

vi.mock('../patterns/home-shortcut', () => ({
  askHomeShortcutOnce: homeShortcut.ask,
}));

afterEach(() => {
  keystore.token = null;
  store.clear();
  homeShortcut.ask.mockClear();
});

const at = (path: string, children: ReactNode) => (
  <MemoryRouter initialEntries={[path]}>
    <ShellGate>{children}</ShellGate>
  </MemoryRouter>
);

const renderGate = () => {
  renderWithProviders(at('/', <p>작업 화면</p>), { fetch: createStubFetch([]) });
};

describe('셸 관문', () => {
  it('미등록이면 등록 화면만 보인다', async () => {
    renderGate();

    expect(await screen.findByText('이 기기는 아직 등록되지 않았습니다')).toBeInTheDocument();
    expect(screen.queryByText('작업 화면')).not.toBeInTheDocument();
  });

  it('등록됐으면 아래 화면을 그대로 통과시킨다', async () => {
    keystore.token = 'tok-1';

    renderGate();

    expect(await screen.findByText('작업 화면')).toBeInTheDocument();
  });

  it('판정 전에는 어느 쪽도 보이지 않는다', () => {
    renderGate();

    expect(screen.getByRole('status')).toHaveTextContent('등록 상태를 확인하는 중입니다');
    expect(screen.queryByText('작업 화면')).not.toBeInTheDocument();
  });

  it('등록하면 「등록되었습니다 · 단말 코드」를 남기고, [확인]을 누를 때 넘어간다', async () => {
    const terminalId = 1001;
    const body = btoa(
      JSON.stringify({ sub: terminalId, terminalCode: 'SYN-TERM-01', plantId: 7, iat: 1757000000 }),
    )
      .replaceAll('+', '-')
      .replaceAll('/', '_');
    const code = `header.${body}.signature`;
    const path = (request: Request) => new URL(request.url).pathname;

    renderWithProviders(at('/', <p>작업 화면</p>), {
      fetch: createStubFetch([
        {
          match: (request) =>
            request.method === 'GET' && path(request) === `/mdm/terminals/${String(terminalId)}`,
          respond: () =>
            jsonResponse({
              terminalId,
              terminalCode: 'SYN-TERM-01',
              plantId: 7,
              terminalTypeCode: 'MOBILE',
              statusCode: 'RUNNING',
              isActive: true,
            }),
        },
        {
          match: (request) => path(request) === '/mdm/workers',
          respond: () =>
            jsonResponse({
              items: [{ workerNo: 'SYN-W-0001', workerName: '작업자 1' }],
              page: { page: 1, size: 100, total: 1 },
            }),
        },
        {
          match: (request) =>
            request.method === 'POST' &&
            path(request) === `/mdm/terminals/${String(terminalId)}:confirm-registration`,
          respond: () =>
            jsonResponse({
              terminalId,
              tokenVersion: 1,
              registrationStatusCode: 'REGISTERED',
              registrationConfirmedAt: '2026-09-14T09:00:00.000Z',
            }),
        },
      ]),
    });

    fireEvent.click(await screen.findByRole('button', { name: '등록 코드 직접 입력' }));
    fireEvent.change(screen.getByLabelText('등록 코드'), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: '등록 코드로 등록' }));

    expect(await screen.findByText('등록되었습니다')).toBeInTheDocument();
    expect(screen.getByText('SYN-TERM-01')).toBeInTheDocument();
    expect(keystore.token).toBe(code);

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByText('등록되었습니다')).toBeInTheDocument();
    expect(screen.queryByText('작업 화면')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '확인' }));

    expect(await screen.findByText('작업 화면')).toBeInTheDocument();
    expect(screen.queryByText('등록되었습니다')).not.toBeInTheDocument();
  });
});

const denied = { errors: [{ scope: 'screen', code: 'PERMISSION_DENIED', message: '거절' }] };

const TwoLookups = () => {
  const { client } = useApiClient();
  const describe = useLoadFailure();
  const items = useQuery({
    queryKey: ['items'],
    queryFn: () => runRequest(() => client.GET('/mdm/items', {})),
  });
  const uoms = useQuery({
    queryKey: ['uoms'],
    queryFn: () => runRequest(() => client.GET('/mdm/uoms', {})),
  });

  return (
    <>
      <p>작업 화면</p>
      {items.isError ? (
        <FailureBanner variant="error" title={describe(items.error, '품목 연결 확인')} />
      ) : null}
      {uoms.isError ? (
        <FailureBanner variant="error" title={describe(uoms.error, '단위 연결 확인')} />
      ) : null}
      {items.isError && uoms.isError ? <AlertBanner title="둘 다 거절됨" /> : null}
    </>
  );
};

describe('등록 만료 알림', () => {
  it('한 화면의 조회가 모두 거절돼도 만료는 한 번만 뜬다', async () => {
    keystore.token = 'tok-1';
    await rememberPlant(7);
    const reject = () => jsonResponse(denied, { status: 401 });

    renderWithProviders(at('/', <TwoLookups />), {
      fetch: createStubFetch([
        { match: (req) => new URL(req.url).pathname === '/mdm/items', respond: reject },
        { match: (req) => new URL(req.url).pathname === '/mdm/uoms', respond: reject },
        { match: (req) => new URL(req.url).pathname === '/mdm/workers', respond: reject },
      ]),
    });

    await screen.findByText('둘 다 거절됨');
    expect(await screen.findByText(messages.httpError.deviceExpired)).toBeInTheDocument();
    expect(screen.getAllByText(messages.httpError.deviceExpired)).toHaveLength(1);
    expect(screen.queryByText(messages.httpError.deviceRejected)).not.toBeInTheDocument();
  });

  it('등록이 풀리면 앞 토큰의 판정을 버린다', async () => {
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(deviceTokenKey, 'dead');

    renderWithProviders(at('/', <p>작업 화면</p>), { fetch: createStubFetch([]), queryClient });

    await screen.findByText('이 기기는 아직 등록되지 않았습니다');
    await waitFor(() => {
      expect(queryClient.getQueryData(deviceTokenKey)).toBeUndefined();
    });
  });

  it('만료면 작업 화면의 내용을 감추고 알림만 둔다', async () => {
    keystore.token = 'tok-1';
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(deviceTokenKey, 'dead');

    renderWithProviders(at('/putaway', <p>작업 화면</p>), {
      fetch: createStubFetch([]),
      queryClient,
    });

    expect(await screen.findByText(messages.httpError.deviceExpired)).toBeInTheDocument();
    expect(screen.queryByText('작업 화면')).not.toBeInTheDocument();
  });

  it('만료여도 사번 확인 화면은 남긴다 - 거기서 등록을 푼다', async () => {
    keystore.token = 'tok-1';
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(deviceTokenKey, 'dead');

    renderWithProviders(at('/', <p>사번 확인</p>), { fetch: createStubFetch([]), queryClient });

    expect(await screen.findByText(messages.httpError.deviceExpired)).toBeInTheDocument();
    expect(screen.getByText('사번 확인')).toBeInTheDocument();
  });

  it('만료가 아니면 작업 화면을 그대로 둔다', async () => {
    keystore.token = 'tok-1';
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(deviceTokenKey, 'alive');

    renderWithProviders(at('/putaway', <p>작업 화면</p>), {
      fetch: createStubFetch([]),
      queryClient,
    });

    expect(await screen.findByText('작업 화면')).toBeInTheDocument();
    expect(screen.queryByText(messages.httpError.deviceExpired)).not.toBeInTheDocument();
  });
});

describe('로컬 네트워크 권한', () => {
  const localNetwork = messages.deviceRegistration.localNetwork;

  const gateWith = (access: LocalNetworkAccess, children: ReactNode = <p>작업 화면</p>) => {
    renderWithProviders(
      <LocalNetworkProvider access={access}>{at('/', children)}</LocalNetworkProvider>,
      { fetch: createStubFetch([]) },
    );
  };

  it('등록 판정 직후 한 번 묻고, 답을 받기 전에는 화면을 세우지 않는다', async () => {
    keystore.token = 'tok-1';
    let answer: (value: 'granted' | 'denied') => void = () => undefined;
    const request = vi.fn(
      () =>
        new Promise<'granted' | 'denied'>((resolve) => {
          answer = resolve;
        }),
    );

    gateWith({ request });

    await waitFor(() => expect(request).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('status')).toHaveTextContent('등록 상태를 확인하는 중입니다');
    expect(screen.queryByText('작업 화면')).not.toBeInTheDocument();

    act(() => {
      answer('granted');
    });

    expect(await screen.findByText('작업 화면')).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(localNetwork.denied)).not.toBeInTheDocument();
  });

  it('미등록 기기에서 거절되면 등록 화면에 알리고 등록 경로는 막지 않는다', async () => {
    gateWith({ request: () => Promise.resolve('denied') });

    expect(await screen.findByText(localNetwork.denied)).toBeInTheDocument();
    expect(screen.getByText('이 기기는 아직 등록되지 않았습니다')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: messages.deviceRegistration.code.switch }),
    ).toBeEnabled();
  });

  it('등록된 기기에서 거절되면 사번 확인 화면에 알리고 사번 입력은 막지 않는다', async () => {
    keystore.token = 'tok-1';

    gateWith({ request: () => Promise.resolve('denied') }, <WorkerSignInScreen />);

    expect(await screen.findByText(localNetwork.denied)).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: messages.deviceRegistration.signIn.keypad.label }),
    ).toBeInTheDocument();
  });
});

describe('필수 갱신 관문', () => {
  const update = messages.appUpdate;
  const releasePath = '/app/mobile-releases/latest';

  const gateAt = (
    path: string,
    respond: () => Response,
    updater: ReturnType<typeof fakeUpdater> = fakeUpdater(),
  ) => {
    renderWithProviders(at(path, <p>작업 화면</p>), {
      fetch: createStubFetch([
        { match: (request) => new URL(request.url).pathname === releasePath, respond },
      ]),
      updater,
    });

    return updater;
  };

  const required = () => jsonResponse(sampleRelease({ versionCode: 3, minRequiredVersionCode: 2 }));

  it('required 면 업무 화면 대신 필수 화면, /outbox 에서는 children 을 그린다', async () => {
    keystore.token = 'tok-1';
    gateAt('/putaway', required);

    expect(await screen.findByText(update.requiredTitle)).toBeInTheDocument();
    expect(screen.queryByText('작업 화면')).not.toBeInTheDocument();

    cleanup();
    gateAt('/outbox', required);

    expect(await screen.findByText('작업 화면')).toBeInTheDocument();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.queryByText(update.requiredTitle)).not.toBeInTheDocument();
  });

  it('installStatus failure 면 installFailed + 「다시 설치」, required 면 여전히 업무를 막는다', async () => {
    keystore.token = 'tok-1';
    let report: (status: InstallStatus) => void = () => undefined;
    gateAt(
      '/putaway',
      required,
      fakeUpdater({
        install: vi.fn((_path: string, onStatus: (status: InstallStatus) => void) => {
          report = onStatus;
          onStatus('pending-user-action');
          return Promise.resolve();
        }),
      }),
    );

    fireEvent.click(await screen.findByRole('button', { name: update.update }));
    await screen.findByText(update.installing);
    act(() => {
      report('failure');
    });

    expect(await screen.findByText(update.installFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: update.retryInstall })).toBeEnabled();
    expect(screen.getByText(update.requiredTitle)).toBeInTheDocument();
    expect(screen.queryByText('작업 화면')).not.toBeInTheDocument();
  });

  const HomeProbe = () => {
    useHomeShortcutOnce();

    return <p>업무 첫 화면</p>;
  };

  const homeAt = (
    path: string,
    respond: () => Response | Promise<Response>,
    queryClient?: QueryClient,
    page: ReactNode = <HomeProbe />,
  ) => {
    renderWithProviders(at(path, page), {
      fetch: createStubFetch([
        { match: (request) => new URL(request.url).pathname === releasePath, respond },
      ]),
      updater: fakeUpdater(),
      queryClient,
    });
  };

  const notFound = () =>
    jsonResponse(
      { errors: [{ scope: 'screen', code: 'MOBILE_RELEASE_NOT_FOUND', message: '없음' }] },
      { status: 404 },
    );

  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

  const setVisibility = (value: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value });
  };

  it('갱신 확인이 끝나기 전에는 홈 화면 추가를 묻지 않는다', async () => {
    keystore.token = 'tok-1';
    let answer: (response: Response) => void = () => undefined;
    homeAt(
      '/screens',
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
    );

    expect(await screen.findByText('업무 첫 화면')).toBeInTheDocument();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(homeShortcut.ask).not.toHaveBeenCalled();

    await act(async () => {
      answer(notFound());
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(homeShortcut.ask).toHaveBeenCalledTimes(1);
  });

  it('이전 결과가 있어도 새 갱신 확인이 끝날 때까지 묻지 않는다', async () => {
    keystore.token = 'tok-1';
    const queryClient = createTestQueryClient();
    queryClient.setQueryData(mobileReleaseKey, { status: 'none' });
    let answer: (response: Response) => void = () => undefined;
    homeAt(
      '/screens',
      () =>
        new Promise<Response>((resolve) => {
          answer = resolve;
        }),
      queryClient,
    );

    await settle();
    expect(homeShortcut.ask).not.toHaveBeenCalled();

    await act(async () => {
      answer(required());
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(await screen.findByText(update.requiredTitle)).toBeInTheDocument();
    expect(homeShortcut.ask).not.toHaveBeenCalled();
  });

  it('다른 화면에서 받은 결과가 있어도 첫 화면의 새 확인이 끝날 때까지 묻지 않는다', async () => {
    keystore.token = 'tok-1';
    const answers: ((response: Response) => void)[] = [];
    const GoHome = () => {
      const navigate = useNavigate();

      return (
        <button type="button" onClick={() => void navigate('/screens')}>
          첫 화면으로
        </button>
      );
    };
    homeAt(
      '/putaway',
      () =>
        new Promise<Response>((resolve) => {
          answers.push(resolve);
        }),
      undefined,
      <Routes>
        <Route path="/screens" element={<HomeProbe />} />
        <Route path="*" element={<GoHome />} />
      </Routes>,
    );

    await waitFor(() => expect(answers).toHaveLength(1));
    await act(async () => {
      answers[0]?.(notFound());
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    fireEvent.click(screen.getByRole('button', { name: '첫 화면으로' }));
    expect(await screen.findByText('업무 첫 화면')).toBeInTheDocument();
    await settle();
    expect(homeShortcut.ask).not.toHaveBeenCalled();

    await waitFor(() => expect(answers).toHaveLength(2));
    await act(async () => {
      answers[1]?.(required());
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(await screen.findByText(update.requiredTitle)).toBeInTheDocument();
    expect(homeShortcut.ask).not.toHaveBeenCalled();
  });

  it('확인이 끝날 때 앱이 가려져 있었으면, 다시 보일 때 한 번 묻는다', async () => {
    keystore.token = 'tok-1';
    setVisibility('hidden');
    try {
      homeAt('/screens', notFound);

      expect(await screen.findByText('업무 첫 화면')).toBeInTheDocument();
      await settle();
      expect(homeShortcut.ask).not.toHaveBeenCalled();

      setVisibility('visible');
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });

      await waitFor(() => expect(homeShortcut.ask).toHaveBeenCalledTimes(1));
      await settle();
      expect(homeShortcut.ask).toHaveBeenCalledTimes(1);
    } finally {
      setVisibility('visible');
    }
  });

  it('다시 보일 때 새 갱신 확인이 진행 중이면 끝날 때까지 묻지 않는다', async () => {
    keystore.token = 'tok-1';
    const queryClient = createTestQueryClient();
    const answers: ((response: Response) => void)[] = [];
    setVisibility('hidden');
    try {
      homeAt(
        '/screens',
        () =>
          new Promise<Response>((resolve) => {
            answers.push(resolve);
          }),
        queryClient,
      );

      await waitFor(() => expect(answers).toHaveLength(1));
      await act(async () => {
        answers[0]?.(notFound());
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      await act(async () => {
        void queryClient.invalidateQueries({ queryKey: mobileReleaseKey });
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(answers).toHaveLength(2);

      setVisibility('visible');
      act(() => {
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await settle();
      expect(homeShortcut.ask).not.toHaveBeenCalled();

      await act(async () => {
        answers[1]?.(required());
        await new Promise((resolve) => setTimeout(resolve, 50));
      });

      expect(await screen.findByText(update.requiredTitle)).toBeInTheDocument();
      expect(homeShortcut.ask).not.toHaveBeenCalled();
    } finally {
      setVisibility('visible');
    }
  });

  it('필수 갱신이면 묻지 않는다', async () => {
    keystore.token = 'tok-1';
    homeAt('/outbox', required);

    expect(await screen.findByText('업무 첫 화면')).toBeInTheDocument();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });

    expect(homeShortcut.ask).not.toHaveBeenCalled();
  });

  it('갱신 확인에 실패해도 업무 첫 화면에서 묻는다', async () => {
    keystore.token = 'tok-1';
    homeAt('/screens', () => jsonResponse({}, { status: 500 }));

    await waitFor(() => expect(homeShortcut.ask).toHaveBeenCalledTimes(1));
  });

  it('서버 500 이면 업무를 막지 않는다', async () => {
    keystore.token = 'tok-1';
    let asked = 0;
    gateAt('/putaway', () => {
      asked += 1;
      return jsonResponse({}, { status: 500 });
    });

    expect(await screen.findByText('작업 화면')).toBeInTheDocument();
    await waitFor(() => expect(asked).toBeGreaterThan(0));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(screen.getByText('작업 화면')).toBeInTheDocument();
    expect(screen.queryByText(update.requiredTitle)).not.toBeInTheDocument();
  });
});
