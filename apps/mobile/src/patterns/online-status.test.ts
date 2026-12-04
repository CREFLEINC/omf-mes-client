import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  noteServerAnswered,
  noteServerSilent,
  useOnlineStatus,
  useProbeWhileSilent,
  useServerReachable,
} from './online-status';

const setOnline = (value: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
};

beforeEach(() => {
  noteServerAnswered();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('연결 상태', () => {
  it('기기가 연결돼 있으면 참이다', () => {
    setOnline(true);

    const { result } = renderHook(() => useOnlineStatus());

    expect(result.current).toBe(true);
  });

  it('끊기면 거짓으로 바뀐다', () => {
    setOnline(true);
    const { result } = renderHook(() => useOnlineStatus());

    setOnline(false);
    act(() => {
      window.dispatchEvent(new Event('offline'));
    });

    expect(result.current).toBe(false);
  });

  it('다시 붙으면 참으로 돌아온다', () => {
    setOnline(false);
    const { result } = renderHook(() => useOnlineStatus());

    setOnline(true);
    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    expect(result.current).toBe(true);
  });

  /* 못 닿는 사정은 online-status.ts 에 적어 두었다. */
  it('망이 붙어 있어도 서버가 답하지 않으면 거짓이다', () => {
    setOnline(true);
    const { result } = renderHook(() => useServerReachable());

    act(() => {
      noteServerSilent();
    });

    expect(result.current).toBe(false);
  });

  it('서버가 다시 답하면 참으로 돌아온다', () => {
    setOnline(true);
    const { result } = renderHook(() => useServerReachable());

    act(() => {
      noteServerSilent();
    });
    act(() => {
      noteServerAnswered();
    });

    expect(result.current).toBe(true);
  });

  /*
   * 기동 직후는 참이다. 아직 아무것도 안 보냈으니 못 닿는다고 단정할 근거가 없고, 첫 조회가
   * 곧 답을 준다. 거짓으로 두면 멀쩡한 단말이 켜질 때마다 오프라인을 보인다.
   *
   * 공용 설정이 회차마다 참으로 되돌리므로 그 값을 그대로 재면 이 갈래가 가려진다 - 모듈을
   * 새로 읽어 아무도 손대지 않은 초깃값을 본다.
   */
  it('아무것도 보내기 전에는 참이다', async () => {
    setOnline(true);
    vi.resetModules();

    const fresh = await import('./online-status');
    const { result } = renderHook(() => fresh.useServerReachable());

    expect(result.current).toBe(true);
  });

  /* 다시 붙었다는 기기 신호는 앞서 못 닿았던 기억을 지운다. 다음 요청이 정정한다. */
  it('망이 다시 붙으면 못 닿았던 기억을 지운다', () => {
    setOnline(true);
    const { result } = renderHook(() => useServerReachable());

    act(() => {
      noteServerSilent();
    });
    expect(result.current).toBe(false);

    act(() => {
      window.dispatchEvent(new Event('online'));
    });

    expect(result.current).toBe(true);
  });
});

describe('못 닿는 동안의 상태 확인', () => {
  const BASE = 'http://192.168.1.75:3110/api';

  beforeEach(() => {
    vi.useFakeTimers();
    setOnline(true);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('닿는 동안에는 보내지 않는다', () => {
    const fetchImpl = vi.fn(() => Promise.resolve(new Response(null)));
    renderHook(() =>
      useProbeWhileSilent(BASE, {
        intervalMs: 100,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    );

    act(() => {
      vi.advanceTimersByTime(1_000);
    });

    expect(fetchImpl).not.toHaveBeenCalled();
  });

  /* 등록 화면처럼 보낼 요청이 없는 화면이 오프라인에 갇히던 자리(2026-12-04). */
  it('못 닿은 뒤 상태 확인이 답을 받으면 다시 닿는 것으로 돌아온다', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(new Response(null, { status: 503 })));
    const { result } = renderHook(() => {
      useProbeWhileSilent(BASE, {
        intervalMs: 100,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      return useServerReachable();
    });

    act(() => {
      noteServerSilent();
    });
    expect(result.current).toBe(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });

    expect(fetchImpl).toHaveBeenCalledWith(`${BASE}/health`, expect.anything());
    expect(result.current).toBe(true);

    /* 돌아온 뒤에는 더 보내지 않는다. */
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('상태 확인도 못 닿으면 그대로 두고 다음 차례에 다시 보낸다', async () => {
    const fetchImpl = vi.fn(() => Promise.reject(new TypeError('Failed to fetch')));
    const { result } = renderHook(() => {
      useProbeWhileSilent(BASE, {
        intervalMs: 100,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      });
      return useServerReachable();
    });

    act(() => {
      noteServerSilent();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(250);
    });

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(result.current).toBe(false);
  });

  it('기기가 망에서 떨어져 있으면 보내지 않는다', async () => {
    const fetchImpl = vi.fn(() => Promise.resolve(new Response(null)));
    renderHook(() =>
      useProbeWhileSilent(BASE, {
        intervalMs: 100,
        fetchImpl: fetchImpl as unknown as typeof fetch,
      }),
    );

    act(() => {
      noteServerSilent();
    });
    setOnline(false);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });

    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
