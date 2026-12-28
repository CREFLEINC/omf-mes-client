import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { deferred } from '../test/deferred';
import { useLatestScan } from './pop-latest-scan';
import { SCAN_TIMEOUT_MS, ScanTimeoutError } from './pop-scan-timeout';

describe('마지막 스캔 조회', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('늦게 온 앞 조회의 응답과 실패는 버리고 마지막 조회만 돌려준다', async () => {
    const { result } = renderHook(() => useLatestScan());
    const first = deferred<string>();
    const second = deferred<string>();
    const third = deferred<string>();

    await act(async () => {
      const looks = [first, second, third].map((each) => result.current.look(() => each.promise));
      third.resolve('C');
      expect(await looks[2]).toEqual({ kind: 'done', value: 'C' });
      first.resolve('A');
      second.reject(new Error('늦은 실패'));
      expect(await looks[0]).toEqual({ kind: 'stale' });
      expect(await looks[1]).toEqual({ kind: 'stale' });
    });
    expect(result.current.isLooking).toBe(false);
  });

  it('조회 없이 처리한 스캔이 들어오면 진행 중이던 조회를 버린다', async () => {
    const { result } = renderHook(() => useLatestScan());
    const first = deferred<string>();

    await act(async () => {
      const look = result.current.look(() => first.promise);
      result.current.supersede();
      first.resolve('A');
      expect(await look).toEqual({ kind: 'stale' });
    });
    expect(result.current.isLooking).toBe(false);
  });

  it('응답이 없으면 요청을 끊고 실패로 돌려준다', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useLatestScan());
    let signal: AbortSignal | undefined;

    await act(async () => {
      const look = result.current.look((each) => {
        signal = each;
        return new Promise<never>(() => undefined);
      });
      await vi.advanceTimersByTimeAsync(SCAN_TIMEOUT_MS);
      const settled = await look;
      expect(settled.kind === 'failed' && settled.cause).toBeInstanceOf(ScanTimeoutError);
    });
    expect(signal?.aborted).toBe(true);
    expect(result.current.isLooking).toBe(false);
  });
});
