import { act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { loginDraftFixture, loginFailureBody, sessionBody } from './fixtures';
import { useLogin } from './queries';

const SESSIONS_PATH = '/app/sessions';

interface RecordedRequest {
  method: string;
  url: URL;
  body: unknown;
  headers: Headers;
}

const sessionsRoute = (respond: (request: Request) => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === SESSIONS_PATH,
  respond,
});

const okRoute = (): StubRoute => sessionsRoute(() => jsonResponse(sessionBody()));

const createRecordingFetch = (
  routes: StubRoute[],
  hold = false,
): { fetch: StubFetch; requests: RecordedRequest[]; release: () => void } => {
  const requests: RecordedRequest[] = [];
  const stub = createStubFetch(routes);
  let release = (): void => {
  };
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  const fetch: StubFetch = async (request) => {
    const body: unknown = request.method === 'GET' ? null : await request.clone().json();

    requests.push({
      method: request.method,
      url: new URL(request.url),
      body,
      headers: request.headers,
    });

    if (hold) await gate;

    return stub(request);
  };

  return { fetch, requests, release };
};

const renderLogin = (fetch: StubFetch, onSuccess = vi.fn()) => {
  const result = renderHookWithProviders(() => useLogin({ onSuccess }), { fetch });

  return { ...result, onSuccess };
};

describe('useLogin — 무엇이 나가는가', () => {
  it('한 번 누르면 세션 만들기 요청이 한 번 나간다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderLogin(recording.fetch);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    expect(recording.requests[0]?.method).toBe('POST');
    expect(recording.requests[0]?.url.pathname).toBe(SESSIONS_PATH);
  });

  it('요청에 멱등 키가 실린다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderLogin(recording.fetch);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    expect(recording.requests[0]?.headers.get('Idempotency-Key')).toBeTruthy();
  });

  it('두 번 시도하면 두 요청의 멱등 키가 서로 다르다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderLogin(recording.fetch);

    act(() => {
      result.current.submit(loginDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    act(() => {
      result.current.submit(loginDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });

    const first = recording.requests[0]?.headers.get('Idempotency-Key');
    const second = recording.requests[1]?.headers.get('Idempotency-Key');

    expect(first).toBeTruthy();
    expect(second).toBeTruthy();
    expect(first).not.toBe(second);
  });

  it('요청 본문이 아이디와 비밀번호 둘뿐이고 주소에는 아무것도 실리지 않는다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const draft = loginDraftFixture();
    const { result } = renderLogin(recording.fetch);

    act(() => {
      result.current.submit(draft);
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    const sent = recording.requests[0];

    expect(sent?.body).toEqual({ loginId: draft.loginId, password: draft.password });
    expect(sent?.url.search).toBe('');
    expect(sent?.url.href).not.toContain(draft.password);
  });

  it('앞뒤 공백을 걷어내지 않고 보낸다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const draft = loginDraftFixture({ loginId: ' SYN-LOGIN-01 ', password: ' SYN-PW-VALUE-01 ' });
    const { result } = renderLogin(recording.fetch);

    act(() => {
      result.current.submit(draft);
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    expect(recording.requests[0]?.body).toEqual({
      loginId: ' SYN-LOGIN-01 ',
      password: ' SYN-PW-VALUE-01 ',
    });
  });
});

describe('useLogin — 응답을 어떻게 가르는가', () => {
  it('200이면 세션을 넘기고 갈래를 세우지 않는다', async () => {
    const session = sessionBody();
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(session))]);
    const { result, onSuccess } = renderLogin(stub);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(onSuccess).toHaveBeenCalledWith(session);
    expect(result.current.outcome).toBeNull();
  });

  it('성공 되먹임이 던지면 침묵하지 않고 서버 갈래가 된다', async () => {
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const onSuccess = vi.fn(() => {
      throw new Error('세션을 담지 못했습니다');
    });
    const { result } = renderLogin(stub, onSuccess);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome?.kind).toBe('server');
    });

    expect(onSuccess).toHaveBeenCalledTimes(1);
  });

  it('성공 되먹임이 던진 원인을 갈래가 안고 간다', async () => {
    const stub = createStubFetch([sessionsRoute(() => jsonResponse(sessionBody()))]);
    const failure = new Error('세션을 담지 못했습니다');
    const { result } = renderLogin(
      stub,
      vi.fn(() => {
        throw failure;
      }),
    );

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome?.kind).toBe('server');
    });

    expect(result.current.outcome).toEqual({ kind: 'server', cause: failure });
  });

  it('401이면 로그인 정보 갈래를 세우고 성공 되먹임을 부르지 않는다', async () => {
    const stub = createStubFetch([
      sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
    ]);
    const { result, onSuccess } = renderLogin(stub);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'credentials' });
    });

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it.each([
    ['본문이 비었을 때', new Response('', { status: 200 })],
    ['본문이 JSON 널일 때', jsonResponse(null)],
  ])('200이어도 %s는 성공으로 다루지 않는다', async (_label, response) => {
    const stub = createStubFetch([sessionsRoute(() => response.clone())]);
    const { result, onSuccess } = renderLogin(stub);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'server' });
    });

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('응답이 오지 않으면 서버 갈래가 된다', async () => {
    const failing: StubFetch = () => Promise.reject(new Error('연결할 수 없습니다'));
    const { result, onSuccess } = renderLogin(failing);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'server' });
    });

    expect(onSuccess).not.toHaveBeenCalled();
  });
});

describe('useLogin — 다시 시도', () => {
  it('1회차 401 뒤 2회차 200이면 갈래가 걷히고 세션이 온다', async () => {
    let calls = 0;
    const stub = createStubFetch([
      sessionsRoute(() => {
        calls += 1;

        return calls === 1
          ? jsonResponse(loginFailureBody(), { status: 401 })
          : jsonResponse(sessionBody());
      }),
    ]);
    const { result, onSuccess } = renderLogin(stub);

    act(() => {
      result.current.submit(loginDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'credentials' });
    });

    act(() => {
      result.current.submit(loginDraftFixture());
    });
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(calls).toBe(2);
    expect(result.current.outcome).toBeNull();
  });

  it('나가는 동안 진행 표시가 서고 응답이 오면 걷힌다', async () => {
    const recording = createRecordingFetch([okRoute()], true);
    const { result } = renderLogin(recording.fetch);

    act(() => {
      result.current.submit(loginDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(true);
    });

    await act(async () => {
      recording.release();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(false);
    });
  });
});

describe('useLogin — resetIfIdle', () => {
  it('멈춰 있으면 갈래를 되돌린다', async () => {
    const stub = createStubFetch([
      sessionsRoute(() => jsonResponse(loginFailureBody(), { status: 401 })),
    ]);
    const { result } = renderLogin(stub);

    act(() => {
      result.current.submit(loginDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'credentials' });
    });

    act(() => {
      result.current.resetIfIdle();
    });

    expect(result.current.outcome).toBeNull();
  });

  it('나가는 중에 부르면 되먹임을 끊지 않는다', async () => {
    const recording = createRecordingFetch([okRoute()], true);
    const { result, onSuccess } = renderLogin(recording.fetch);

    act(() => {
      result.current.submit(loginDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(true);
    });

    act(() => {
      result.current.resetIfIdle();
    });

    expect(result.current.isSubmitting).toBe(true);

    await act(async () => {
      recording.release();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });
});
