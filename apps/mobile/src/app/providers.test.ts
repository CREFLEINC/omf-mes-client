import { NETWORK_ERROR, normalizeApiError } from '@omf-mes/api-client';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../patterns/request';
import { appQueryDefaults } from './providers';

const offline = () =>
  new ApiRequestError(NETWORK_ERROR, { cause: new TypeError('Failed to fetch') });

const read = (queryFn: () => Promise<unknown>) =>
  new QueryClient({ defaultOptions: appQueryDefaults })
    .fetchQuery({ queryKey: ['probe'], queryFn })
    .then(
      (data) => ({ data }),
      (error: unknown) => ({ error }),
    );

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('PDA 캐시 기본값 — 조회 실패의 종결', () => {
  it('통신 오류는 1초, 3초 뒤 두 번 다시 묻고 그래도 안 되면 오류로 끝낸다', async () => {
    const queryFn = vi.fn(() => Promise.reject(offline()));
    const outcome = read(queryFn);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(queryFn).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(3_000);

    await expect(outcome).resolves.toHaveProperty('error');
    expect(queryFn).toHaveBeenCalledTimes(3);
  });

  it('무선이 잠깐 끊겼다 돌아오면 작업자가 다시 누르지 않아도 회복한다', async () => {
    const queryFn = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(offline())
      .mockResolvedValueOnce(['row']);
    const outcome = read(queryFn);

    await vi.advanceTimersByTimeAsync(1_000);

    await expect(outcome).resolves.toEqual({ data: ['row'] });
  });

  it('없는 자료(404)는 다시 묻지 않는다', async () => {
    const queryFn = vi.fn(() => Promise.reject(new ApiRequestError(normalizeApiError(404, null))));

    await expect(read(queryFn)).resolves.toHaveProperty('error');
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('변경 요청은 다시 보내지 않는다', async () => {
    const mutationFn = vi.fn(() => Promise.reject(offline()));
    const observer = new MutationObserver(new QueryClient({ defaultOptions: appQueryDefaults }), {
      mutationFn,
    });

    await expect(observer.mutate()).rejects.toBeInstanceOf(ApiRequestError);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(mutationFn).toHaveBeenCalledTimes(1);
  });
});
