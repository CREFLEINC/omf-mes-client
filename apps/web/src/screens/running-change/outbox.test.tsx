import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';

import { MAX_AUTO_ATTEMPTS, retryDelayOf } from '../../patterns/outbox-policy';

import { makeConsumption, WORKER_NO } from './fixtures';
import { useOutbox } from './outbox';

const BODY = {
  workOrderId: 1001,
  itemId: 2002,
  lotId: 90202,
  replacedConsumptionId: 55001,
  inputQty: 120,
  uomId: 11,
  occurredAt: '2026-09-02T09:12:00+09:00',
};

const secondBody = { ...BODY, lotId: 90203 };

interface Attempt {
  key: string | null;
  workerNo: string | null;
  lotId: number;
}

const routes = (
  attempts: Attempt[],
  behave: (attempt: number) => Response | 'network',
): StubRoute[] => [
  {
    match: (request) =>
      request.method === 'POST' &&
      new URL(request.url).pathname === '/production/material-consumptions',
    respond: (request) => {
      const index = attempts.length;
      const outcome = behave(index);

      const clone = request.clone();
      void clone.json().then((body: { lotId: number }) => {
        const attempt = attempts[index];
        if (attempt !== undefined) attempt.lotId = body.lotId;
      });

      attempts.push({
        key: request.headers.get('Idempotency-Key'),
        workerNo: request.headers.get('X-Worker-No'),
        lotId: 0,
      });

      if (outcome === 'network') throw new TypeError('연결 끊김');

      return outcome;
    },
  },
];

beforeEach(() => {
  globalThis.localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('교체 등록 큐', () => {
  it('담자마자 미전송 건수가 오르고 사번·멱등 키를 실어 보낸다', async () => {
    const attempts: Attempt[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(
        routes(attempts, () => jsonResponse(makeConsumption(), { status: 201 })),
      ),
    });

    act(() => {
      result.current.enqueue(WORKER_NO, BODY);
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(1);
    });

    expect(attempts[0]?.workerNo).toBe(WORKER_NO);
    expect(attempts[0]?.key).toBeTruthy();

    await waitFor(() => {
      expect(result.current.pendingCount).toBe(0);
    });
    expect(result.current.accepted).toHaveLength(1);
  });

  it('통신 실패 뒤 다시 보낼 때 같은 멱등 키를 쓴다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const attempts: Attempt[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(
        routes(attempts, (index) =>
          index === 0 ? 'network' : jsonResponse(makeConsumption(), { status: 201 }),
        ),
      ),
    });

    act(() => {
      result.current.enqueue(WORKER_NO, BODY);
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(1);
    });
    expect(result.current.pendingCount).toBe(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6_000);
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(2);
    });
    expect(attempts[1]?.key).toBe(attempts[0]?.key);
  });

  it('서버가 거부하면 그 건만 내리고 뒤엣것은 그대로 보낸다', async () => {
    const attempts: Attempt[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(
        routes(attempts, (index) =>
          index === 0
            ? jsonResponse({ code: 'INVALID_STATE', message: '거부' }, { status: 400 })
            : jsonResponse(makeConsumption(), { status: 201 }),
        ),
      ),
    });

    act(() => {
      result.current.enqueue(WORKER_NO, BODY);
      result.current.enqueue(WORKER_NO, secondBody);
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(2);
    });

    await waitFor(() => {
      expect(result.current.pendingCount).toBe(0);
    });
    expect(result.current.rejections).toHaveLength(1);
    expect(result.current.accepted).toHaveLength(1);
  });

  it('저장소에 남은 항목 중 교체 축이 빠진 것은 보내지 않는다', async () => {
    globalThis.localStorage.setItem(
      'omf-mes.running-change.outbox',
      JSON.stringify([
        { idempotencyKey: 'a', workerNo: WORKER_NO, body: BODY },
        {
          idempotencyKey: 'b',
          workerNo: WORKER_NO,
          body: { ...BODY, replacedConsumptionId: undefined },
        },
      ]),
    );

    const attempts: Attempt[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(
        routes(attempts, () => jsonResponse(makeConsumption(), { status: 201 })),
      ),
    });

    await waitFor(() => {
      expect(result.current.pendingCount).toBe(0);
    });

    expect(attempts).toHaveLength(1);
    expect(attempts[0]?.key).toBe('a');
  });
  it('서버 오류(503)에서는 큐에 남아 같은 멱등 키로 다시 나간다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const attempts: Attempt[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(
        routes(attempts, (index) =>
          index === 0
            ? jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 })
            : jsonResponse(makeConsumption(), { status: 201 }),
        ),
      ),
    });

    act(() => {
      result.current.enqueue(WORKER_NO, BODY);
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(1);
    });
    expect(result.current.pendingCount).toBe(1);
    expect(result.current.rejections).toHaveLength(0);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(retryDelayOf(1) + 1_000);
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(2);
    });
    expect(attempts[1]?.key).toBe(attempts[0]?.key);

    await waitFor(() => {
      expect(result.current.accepted).toHaveLength(1);
    });
  });

  it('서버 오류가 이어지면 자동 재전송만 멈추고 항목은 남는다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const attempts: Attempt[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(
        routes(attempts, () => jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 })),
      ),
    });

    act(() => {
      result.current.enqueue(WORKER_NO, BODY);
    });

    for (let tried = 1; tried < MAX_AUTO_ATTEMPTS; tried += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(retryDelayOf(tried) + 1_000);
      });
    }

    await waitFor(() => {
      expect(result.current.isStalled).toBe(true);
    });
    expect(result.current.pendingCount).toBe(1);
    expect(result.current.rejections).toHaveLength(0);

    const sentSoFar = attempts.length;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(retryDelayOf(MAX_AUTO_ATTEMPTS) * 3);
    });
    expect(attempts).toHaveLength(sentSoFar);

    await act(async () => {
      result.current.retryNow();
      await vi.advanceTimersByTimeAsync(0);
    });

    await waitFor(() => {
      expect(attempts.length).toBeGreaterThan(sentSoFar);
    });
    expect(result.current.isStalled).toBe(false);
    expect(attempts.at(-1)?.key).toBe(attempts[0]?.key);
  });
});
