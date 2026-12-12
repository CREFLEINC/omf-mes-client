import { act, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubFetch,
  type StubRoute,
} from '../../test/api-harness';
import { currentMismatchBody, passwordDraftFixture } from './fixtures';
import { useChangePassword } from './queries';

const CHANGE_PASSWORD_PATH = '/app/users/me:change-password';

const noContentResponse = (): Response => new Response(null, { status: 204 });

interface RecordedRequest {
  method: string;
  url: URL;
  body: unknown;
  headers: Headers;
}

const changeRoute = (respond: (request: Request) => Response): StubRoute => ({
  match: (request) => new URL(request.url).pathname === CHANGE_PASSWORD_PATH,
  respond,
});

const okRoute = (): StubRoute => changeRoute(() => noContentResponse());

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
    const body: unknown = await request.clone().json();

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

const renderChange = (fetch: StubFetch, onSuccess = vi.fn()) => {
  const result = renderHookWithProviders(() => useChangePassword({ onSuccess }), { fetch });

  return { ...result, onSuccess };
};

const keyOf = (request: RecordedRequest | undefined): string | null =>
  request?.headers.get('Idempotency-Key') ?? null;

describe('useChangePassword — 무엇이 나가는가', () => {
  it('한 번 보내면 변경 요청이 한 번 나간다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    expect(recording.requests[0]?.method).toBe('POST');
    expect(recording.requests[0]?.url.pathname).toBe(CHANGE_PASSWORD_PATH);
  });

  it('요청에 UUID 형식의 멱등 키가 실린다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    expect(keyOf(recording.requests[0])).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('본문에 계약이 정한 두 칸만 실린다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderChange(recording.fetch);
    const draft = passwordDraftFixture();

    act(() => {
      result.current.submit(draft);
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    expect(recording.requests[0]?.body).toEqual({
      currentPassword: draft.currentPassword,
      newPassword: draft.newPassword,
    });
    expect(Object.keys(recording.requests[0]?.body as object)).toHaveLength(2);
  });

  it('주소에 자격이 실리지 않는다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderChange(recording.fetch);
    const draft = passwordDraftFixture();

    act(() => {
      result.current.submit(draft);
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    const url = recording.requests[0]?.url;

    expect(url?.search).toBe('');
    expect(url?.href).not.toContain(draft.currentPassword);
    expect(url?.href).not.toContain(draft.newPassword);
  });
});

describe('useChangePassword — 멱등 키의 수명 (결정 ②)', () => {
  it('재시도는 첫 요청과 같은 키로 나간다', async () => {
    const recording = createRecordingFetch([
      changeRoute(() => {
        throw new Error('연결 실패(합성)');
      }),
    ]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'network' });
    });

    act(() => {
      result.current.retry();
    });

    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });

    expect(keyOf(recording.requests[0])).toBeTruthy();
    expect(keyOf(recording.requests[1])).toBe(keyOf(recording.requests[0]));
  });

  it('값을 고쳐 다시 보내면 새 키로 나간다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    act(() => {
      result.current.submit(passwordDraftFixture({ newPassword: 'SYN-NEXT-0002' }));
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });

    expect(keyOf(recording.requests[1])).not.toBe(keyOf(recording.requests[0]));
  });

  it('통신 실패 뒤 같은 값을 다시 보내면 키가 유지된다', async () => {
    const recording = createRecordingFetch([
      changeRoute(() => {
        throw new Error('연결 실패(합성)');
      }),
    ]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'network' });
    });

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });

    expect(keyOf(recording.requests[1])).toBe(keyOf(recording.requests[0]));
  });

  it('성공 뒤 같은 값을 다시 보내면 새 키로 나간다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });

    expect(keyOf(recording.requests[1])).not.toBe(keyOf(recording.requests[0]));
  });

  it('성공 뒤 재시도하면 아무것도 나가지 않는다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result, onSuccess } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    act(() => {
      result.current.retry();
    });

    expect(recording.requests).toHaveLength(1);

    act(() => {
      result.current.submit(passwordDraftFixture({ newPassword: 'SYN-NEXT-0004' }));
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });
  });

  it('통신 실패 뒤 확인 칸만 달라진 것은 같은 시도로 본다', async () => {
    const recording = createRecordingFetch([
      changeRoute(() => {
        throw new Error('연결 실패(합성)');
      }),
    ]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'network' });
    });

    act(() => {
      result.current.submit(passwordDraftFixture({ confirmPassword: 'SYN-NEXT-0003' }));
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });

    expect(keyOf(recording.requests[1])).toBe(keyOf(recording.requests[0]));
  });

  it('401 뒤 같은 값을 다시 보내면 키가 유지된다', async () => {
    const recording = createRecordingFetch([
      changeRoute(() => jsonResponse(currentMismatchBody(), { status: 401 })),
    ]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'currentMismatch' });
    });

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(2);
    });

    expect(keyOf(recording.requests[1])).toBe(keyOf(recording.requests[0]));
  });

  it('보낸 적 없이 재시도하면 아무것도 나가지 않는다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.retry();
    });

    expect(recording.requests).toHaveLength(0);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(recording.requests).toHaveLength(1);
    });
  });
});

describe('useChangePassword — 응답을 어떻게 읽는가', () => {
  it('204를 받으면 성공 되먹임이 불린다', async () => {
    const recording = createRecordingFetch([okRoute()]);
    const { result, onSuccess } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });

    expect(result.current.outcome).toBeNull();
  });

  it('401을 받으면 현재 비밀번호 불일치 갈래가 된다', async () => {
    const recording = createRecordingFetch([
      changeRoute(() => jsonResponse(currentMismatchBody(), { status: 401 })),
    ]);
    const { result, onSuccess } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'currentMismatch' });
    });

    expect(onSuccess).not.toHaveBeenCalled();
  });

  it('응답이 없으면 통신 실패 갈래가 된다', async () => {
    const recording = createRecordingFetch([
      changeRoute(() => {
        throw new Error('연결 실패(합성)');
      }),
    ]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'network' });
    });
  });

  it('가를 근거가 없는 응답은 상태 코드를 안고 온다', async () => {
    const recording = createRecordingFetch([changeRoute(() => jsonResponse({}, { status: 500 }))]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'unknown', status: 500 });
    });
  });
});

describe('useChangePassword — 나가는 중과 되돌리기', () => {
  it('나가는 중에는 보내는 중임을 알린다', async () => {
    const recording = createRecordingFetch([okRoute()], true);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });

    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(true);
    });

    act(() => {
      recording.release();
    });

    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(false);
    });
  });

  it('나가는 중에 되돌리기를 불러도 성공 되먹임이 살아 있다', async () => {
    const recording = createRecordingFetch([okRoute()], true);
    const { result, onSuccess } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(true);
    });

    act(() => {
      result.current.resetIfIdle();
    });

    act(() => {
      recording.release();
    });

    await waitFor(() => {
      expect(onSuccess).toHaveBeenCalledTimes(1);
    });
  });

  it('나가는 중에 다시 보내면 두 번째 요청이 나가지 않는다', async () => {
    const recording = createRecordingFetch([okRoute()], true);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(true);
    });

    act(() => {
      result.current.submit(passwordDraftFixture({ newPassword: 'SYN-NEXT-0005' }));
    });

    act(() => {
      recording.release();
    });

    await waitFor(() => {
      expect(result.current.isSubmitting).toBe(false);
    });

    expect(recording.requests).toHaveLength(1);
  });

  it('멈춰 있을 때 되돌리면 앞 시도의 갈래가 걷힌다', async () => {
    const recording = createRecordingFetch([
      changeRoute(() => jsonResponse(currentMismatchBody(), { status: 401 })),
    ]);
    const { result } = renderChange(recording.fetch);

    act(() => {
      result.current.submit(passwordDraftFixture());
    });
    await waitFor(() => {
      expect(result.current.outcome).toEqual({ kind: 'currentMismatch' });
    });

    act(() => {
      result.current.resetIfIdle();
    });

    expect(result.current.outcome).toBeNull();
  });
});
