// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  POP_SERVER_PROBE_INTERVAL_MS,
  fetchNotingServerReach,
  noteServerAnswered,
  noteServerSilent,
  usePopConnection,
} from './pop-online';

const HEALTH = '/api/health';
const request = (): Request => new Request('http://pop.test/api/app/terminal-work-counts');

const setOnLine = (value: boolean): void => {
  Object.defineProperty(navigator, 'onLine', { configurable: true, get: () => value });
};

describe('POP 연결 표시', () => {
  beforeEach(() => {
    setOnLine(true);
    noteServerAnswered();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    setOnLine(true);
    noteServerAnswered();
  });

  it('요청에 답이 오면 온라인이다 — 401 · 500 도 답이다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 500 })),
    );
    const { result } = renderHook(() => usePopConnection(null));

    await act(async () => {
      await fetchNotingServerReach(request());
    });

    expect(result.current).toBe('online');
  });

  it('요청이 서버에 닿지 못하면 「서버 연결 오류」다 — 단말은 망에 붙어 있다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch');
      }),
    );
    const { result } = renderHook(() => usePopConnection(null));

    await act(async () => {
      await expect(fetchNotingServerReach(request())).rejects.toThrow('Failed to fetch');
    });

    expect(result.current).toBe('server-down');
  });

  it.each([502, 503, 504])('앞단이 %i 로 답하면 서버의 답으로 치지 않는다', async (status) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status })),
    );
    const { result } = renderHook(() => usePopConnection(null));

    await act(async () => {
      await fetchNotingServerReach(request());
    });

    expect(result.current).toBe('server-down');
  });

  it('화면이 스스로 그만둔 요청은 연결 문제로 적지 않는다', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new DOMException('aborted', 'AbortError');
      }),
    );
    const { result } = renderHook(() => usePopConnection(null));

    await act(async () => {
      await expect(fetchNotingServerReach(request())).rejects.toThrow('aborted');
    });

    expect(result.current).toBe('online');
  });

  it('단말이 망에서 떨어지면 오프라인이고, 다시 붙으면 앞서 못 닿았던 기억을 지운다', () => {
    const { result } = renderHook(() => usePopConnection(null));

    act(() => {
      noteServerSilent();
      setOnLine(false);
      window.dispatchEvent(new Event('offline'));
    });
    expect(result.current).toBe('offline');

    act(() => {
      setOnLine(true);
      window.dispatchEvent(new Event('online'));
    });
    expect(result.current).toBe('online');
  });

  it('서버가 답하지 않는 동안만 상태 확인을 보내고, 답이 오면 온라인으로 돌아온다', async () => {
    vi.useFakeTimers();
    const probe = vi.fn(async () => new Response(null, { status: 502 }));
    vi.stubGlobal('fetch', probe);
    const { result } = renderHook(() => usePopConnection(HEALTH));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POP_SERVER_PROBE_INTERVAL_MS * 2);
    });
    expect(probe).not.toHaveBeenCalled();

    act(() => {
      noteServerSilent();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POP_SERVER_PROBE_INTERVAL_MS);
    });
    expect(probe).toHaveBeenCalledWith(HEALTH, expect.objectContaining({ cache: 'no-store' }));
    expect(result.current).toBe('server-down');

    probe.mockImplementation(async () => new Response(null, { status: 200 }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POP_SERVER_PROBE_INTERVAL_MS);
    });
    expect(result.current).toBe('online');

    const sent = probe.mock.calls.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POP_SERVER_PROBE_INTERVAL_MS * 3);
    });
    expect(probe.mock.calls.length).toBe(sent);
  });

  it('상태 확인이 답 없이 멈추면 끊고 다음 확인을 이어서 보낸다', async () => {
    vi.useFakeTimers();
    const probe = vi.fn(
      (_url: string, init?: RequestInit): Promise<Response> =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('aborted', 'AbortError'));
          });
        }),
    );
    vi.stubGlobal('fetch', probe);
    const { result } = renderHook(() => usePopConnection(HEALTH));

    act(() => {
      noteServerSilent();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(POP_SERVER_PROBE_INTERVAL_MS);
    });
    expect(probe).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(POP_SERVER_PROBE_INTERVAL_MS);
    });
    expect(probe).toHaveBeenCalledTimes(2);
    expect(result.current).toBe('server-down');
  });
});
