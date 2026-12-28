import { NETWORK_ERROR, normalizeApiError } from '@omf-mes/api-client';
import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError } from '../patterns/request';
import { appQueryDefaults } from './providers';

const setVisibility = (value: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { value, configurable: true });
};

const offline = () =>
  new ApiRequestError(NETWORK_ERROR, { cause: new TypeError('Failed to fetch') });

const answered = (status: number) =>
  new ApiRequestError(normalizeApiError(status, null), { httpStatus: status });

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
  setVisibility('visible');
});

describe('앱 캐시 기본값 — 조회 실패의 종결', () => {
  it('통신 오류는 1초, 3초 뒤 두 번 다시 묻고 그래도 안 되면 오류로 끝낸다', async () => {
    const queryFn = vi.fn(() => Promise.reject(offline()));
    const outcome = read(queryFn);

    await vi.advanceTimersByTimeAsync(999);
    expect(queryFn).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(queryFn).toHaveBeenCalledTimes(2);

    await vi.advanceTimersByTimeAsync(3_000);
    expect(queryFn).toHaveBeenCalledTimes(3);

    await expect(outcome).resolves.toHaveProperty('error');
    expect(queryFn).toHaveBeenCalledTimes(3);
  });

  it('서버가 잠깐 멈췄다 돌아오면 사용자가 누르지 않아도 회복한다', async () => {
    const queryFn = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(answered(502))
      .mockResolvedValueOnce(['row']);
    const outcome = read(queryFn);

    await vi.advanceTimersByTimeAsync(1_000);

    await expect(outcome).resolves.toEqual({ data: ['row'] });
  });

  it.each([400, 401, 403, 404, 409, 500])(
    '%i 는 다시 묻지 않고 바로 오류로 끝낸다',
    async (status) => {
      const queryFn = vi.fn(() => Promise.reject(answered(status)));

      await expect(read(queryFn)).resolves.toHaveProperty('error');
      expect(queryFn).toHaveBeenCalledTimes(1);
    },
  );

  it('문서가 숨겨져 있으면 다시 묻지 않는다 — 재시도가 보류돼 로딩에 갇히던 결함을 되살리지 않는다', async () => {
    setVisibility('hidden');
    const queryFn = vi.fn(() => Promise.reject(offline()));

    await expect(read(queryFn)).resolves.toHaveProperty('error');
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('변경 요청은 다시 보내지 않는다 — 사용자가 같은 Idempotency-Key 로 다시 보낸다', async () => {
    const mutationFn = vi.fn(() => Promise.reject(offline()));
    const observer = new MutationObserver(new QueryClient({ defaultOptions: appQueryDefaults }), {
      mutationFn,
    });

    await expect(observer.mutate()).rejects.toBeInstanceOf(ApiRequestError);
    await vi.advanceTimersByTimeAsync(10_000);

    expect(mutationFn).toHaveBeenCalledTimes(1);
  });

  it('주기 재조회를 전역으로 걸지 않는다 — 대시보드만 예외다(omf-all-around#115)', () => {
    expect(appQueryDefaults.queries?.refetchInterval).toBeUndefined();
    expect(appQueryDefaults.queries?.refetchOnWindowFocus).toBe(false);
  });

  it('첫 요청은 오프라인 보고와 무관하게 나간다', () => {
    expect(appQueryDefaults.queries?.networkMode).toBe('always');
    expect(appQueryDefaults.mutations?.networkMode).toBe('always');
  });
});
