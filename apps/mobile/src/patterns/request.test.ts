import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { noteServerAnswered, noteServerSilent, useServerReachable } from './online-status';
import { ApiRequestError, runRequest, type ApiCallResult } from './request';

beforeEach(() => {
  noteServerAnswered();
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
});

const reachable = (): boolean => renderHook(() => useServerReachable()).result.current;

const answered = <T>(status: number, data: T): (() => Promise<ApiCallResult<T>>) => {
  const response = new Response(null, { status });

  return () => Promise.resolve({ data, response } as ApiCallResult<T>);
};

describe('요청이 남기는 연결 기록', () => {
  it('응답이 아예 없으면 닿지 못한 것으로 적는다', async () => {
    await expect(
      runRequest(() => Promise.reject(new TypeError('Failed to fetch'))),
    ).rejects.toBeInstanceOf(ApiRequestError);

    expect(reachable()).toBe(false);
  });

  it('화면을 떠나 끊은 요청은 닿지 못한 것으로 적지 않는다', async () => {
    await expect(
      runRequest(() =>
        Promise.reject(new DOMException('The operation was aborted.', 'AbortError')),
      ),
    ).rejects.toBeInstanceOf(ApiRequestError);

    expect(reachable()).toBe(true);
  });

  it('제한 시간을 넘겨 끊긴 요청은 닿지 못한 것으로 적는다', async () => {
    await expect(
      runRequest(() => Promise.reject(new DOMException('No response', 'TimeoutError'))),
    ).rejects.toBeInstanceOf(ApiRequestError);

    expect(reachable()).toBe(false);
  });

  it('오류 응답은 닿은 것으로 적는다', async () => {
    noteServerSilent();
    expect(reachable()).toBe(false);

    await expect(runRequest(answered(401, null))).rejects.toBeInstanceOf(ApiRequestError);

    expect(reachable()).toBe(true);
  });

  it('닿지 못한 뒤에 답이 오면 도로 닿은 것으로 적는다', async () => {
    await expect(
      runRequest(() => Promise.reject(new TypeError('Failed to fetch'))),
    ).rejects.toBeInstanceOf(ApiRequestError);
    expect(reachable()).toBe(false);

    await expect(runRequest(answered(200, { ok: true }))).resolves.toEqual({ ok: true });

    expect(reachable()).toBe(true);
  });
});
