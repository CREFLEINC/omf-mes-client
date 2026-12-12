import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_AUTO_ATTEMPTS, retryDelayOf } from '../../patterns/outbox-policy';
import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { appendToStoredOutbox, useOutbox } from './outbox';

const BODY = {
  workOrderId: 1001,
  itemId: 1001,
  lotId: 1001,
  inputQty: 30,
  uomId: 1001,
  occurredAt: '2026-09-03T09:12:00+09:00',
};

describe('useOutbox — 끝나지 않는 장애에서 멈추되 담긴 것은 남긴다', () => {
  const unavailable = (sent?: Request[]) => [
    {
      match: (request: Request) =>
        new URL(request.url).pathname === '/production/material-consumptions',
      respond: (request: Request) => {
        sent?.push(request);

        return jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 });
      },
    },
  ];

  beforeEach(() => {
    globalThis.localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    globalThis.localStorage.clear();
  });

  const runOutRetries = async (): Promise<void> => {
    for (let tried = 1; tried < MAX_AUTO_ATTEMPTS; tried += 1) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(retryDelayOf(tried) + 1_000);
      });
    }
  };

  it('자동 재전송을 멈춰도 담긴 것은 큐에 남는다', async () => {
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(unavailable()),
    });

    act(() => {
      result.current.enqueue('900123', BODY);
    });

    await runOutRetries();

    expect(result.current.isStalled).toBe(true);
    expect(result.current.pendingCount).toBe(1);
    expect(result.current.rejections).toHaveLength(0);
  });

  it('멈춘 뒤에는 더 던지지 않고, 사람이 누르면 같은 멱등 키로 다시 나간다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(unavailable(sent)),
    });

    act(() => {
      result.current.enqueue('900123', BODY);
    });

    await runOutRetries();
    const sentSoFar = sent.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(retryDelayOf(MAX_AUTO_ATTEMPTS) * 3);
    });
    expect(sent).toHaveLength(sentSoFar);

    await act(async () => {
      result.current.retryNow();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(result.current.isStalled).toBe(false);
    expect(sent.length).toBeGreaterThan(sentSoFar);
    expect(sent.at(-1)?.headers.get('Idempotency-Key')).toBe(
      sent[0]?.headers.get('Idempotency-Key'),
    );
  });
});

describe('appendToStoredOutbox — 화면을 떠날 때 저장된 큐에 덧붙인다', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it('덧붙인 항목을 다음에 뜬 훅이 읽어 한 번 보낸다', async () => {
    appendToStoredOutbox('SAMPLE-W-0001', BODY);
    const stored = JSON.parse(
      globalThis.localStorage.getItem('omf-mes.material-input-scan.outbox') ?? '[]',
    ) as { idempotencyKey: string; workerNo: string; body: unknown }[];
    expect(stored).toHaveLength(1);
    expect(stored[0]?.workerNo).toBe('SAMPLE-W-0001');
    expect(stored[0]?.idempotencyKey).not.toBe('');

    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === '/production/material-consumptions',
          respond: (request: Request) => {
            sent.push(request);

            return jsonResponse(
              { ...BODY, materialConsumptionId: 1, consumptionNo: 'SAMPLE-MC-1' },
              { status: 201 },
            );
          },
        },
      ]),
    });

    await vi.waitFor(() => {
      expect(result.current.pendingCount).toBe(0);
    });
    expect(sent).toHaveLength(1);
  });
});

describe('useOutbox — 목록에서 고른 반제품 투입의 길', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it('US5-3 저장된 큐를 다시 보낼 때 본문 inputPathCode LIST 가 그대로 나간다', async () => {
    appendToStoredOutbox('SAMPLE-W-0001', { ...BODY, inputPathCode: 'LIST' });
    const bodies: unknown[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === '/production/material-consumptions',
          respond: async (request: Request) => {
            bodies.push(await request.clone().json());

            return jsonResponse(
              { ...BODY, materialConsumptionId: 2, consumptionNo: 'SAMPLE-MC-2' },
              { status: 201 },
            );
          },
        },
      ]),
    });

    await vi.waitFor(() => {
      expect(result.current.pendingCount).toBe(0);
    });
    expect(bodies).toEqual([expect.objectContaining({ inputPathCode: 'LIST' })]);
  });
});
