// @vitest-environment jsdom

import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_AUTO_ATTEMPTS, retryDelayOf } from '../../patterns/outbox-policy';
import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { unsentInputCount, useOutbox } from './outbox';

const storeEntry = (body: object): void => {
  globalThis.localStorage.setItem(
    'omf-mes.material-input-scan.outbox',
    JSON.stringify([{ idempotencyKey: 'sample-key', workerNo: 'SAMPLE-W-0001', body }]),
  );
};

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

describe('useOutbox — 저장된 큐', () => {
  beforeEach(() => {
    globalThis.localStorage.clear();
  });

  it('남은 항목을 다음에 뜬 훅이 읽어 한 번 보낸다', async () => {
    storeEntry(BODY);
    expect(unsentInputCount(BODY.workOrderId)).toBe(1);
    expect(unsentInputCount(BODY.workOrderId + 1)).toBe(0);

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
    storeEntry({ ...BODY, inputPathCode: 'LIST' });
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
