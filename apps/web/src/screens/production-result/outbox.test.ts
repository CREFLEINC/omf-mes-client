import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_AUTO_ATTEMPTS, retryDelayOf } from '../../patterns/outbox-policy';
import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { isSendableEntry, useOutbox, type OutboxEntry } from './outbox';

describe('isSendableEntry — 저장소에서 읽은 값을 믿지 않는다', () => {
  const body = {
    workOrderId: 1001,
    goodQty: 120,
    uomId: 10,
    occurredAt: '2026-09-02T09:12:00+09:00',
  };

  const entry = { idempotencyKey: 'key-1', workerNo: '900123', body };

  it('갖출 것을 갖춘 항목은 보낼 수 있다', () => {
    expect(isSendableEntry(entry)).toBe(true);
  });

  it('멱등 키가 비면 보내지 않는다 — 재전송이 새 실적이 된다', () => {
    expect(isSendableEntry({ ...entry, idempotencyKey: '' })).toBe(false);
  });

  it('사번이 없으면 보내지 않는다 — 없으면 서버가 거부한다', () => {
    expect(isSendableEntry({ idempotencyKey: 'key-1', body })).toBe(false);
    expect(isSendableEntry({ ...entry, workerNo: '' })).toBe(false);
  });

  it('계약이 필수로 둔 칸이 빠지면 보내지 않는다', () => {
    const required = ['workOrderId', 'goodQty', 'uomId', 'occurredAt'];

    for (const field of required) {
      const broken: Record<string, unknown> = { ...body };
      delete broken[field];

      expect(isSendableEntry({ ...entry, body: broken })).toBe(false);
    }
  });

  it('객체가 아닌 값은 보내지 않는다', () => {
    expect(isSendableEntry(null)).toBe(false);
    expect(isSendableEntry('key-1')).toBe(false);
    expect(isSendableEntry({ ...entry, body: null })).toBe(false);
  });
});

describe('useOutbox — 끝나지 않는 장애에서 멈추되 실적은 남긴다', () => {
  const body = {
    workOrderId: 1001,
    goodQty: 120,
    uomId: 1001,
    occurredAt: '2026-09-02T09:12:00+09:00',
    resultSourceCode: 'MANUAL',
  } satisfies OutboxEntry['body'];

  const alwaysUnavailable = [
    {
      match: (request: Request) =>
        new URL(request.url).pathname === '/production/production-results',
      respond: () => jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 }),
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

  it('서버 적용 후에만 후속 흐름을 깨우고 LOT 대기 표시를 내린다', async () => {
    const onApplied = vi.fn();
    const withLot = {
      ...body,
      lotAllocations: [{ lotId: 90101, allocatedQty: 120 }],
    } satisfies OutboxEntry['body'];
    const { result } = renderHookWithProviders(() => useOutbox({ onApplied }), {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === '/production/production-results',
          respond: () => jsonResponse({ productionResultId: 501 }, { status: 201 }),
        },
      ]),
    });

    act(() => {
      result.current.enqueue('900123', withLot);
    });

    expect(result.current.isPendingForLot(90101)).toBe(true);
    expect(onApplied).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(onApplied).toHaveBeenCalledTimes(1);
    expect(onApplied.mock.calls[0]?.[0].body).toEqual(withLot);
    expect(onApplied.mock.calls[0]?.[1]).toEqual({ productionResultId: 501 });
    expect(result.current.isPendingForLot(90101)).toBe(false);
  });

  it('자동 재전송을 멈춰도 실적은 큐에 남는다', async () => {
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(alwaysUnavailable),
    });

    act(() => {
      result.current.enqueue('900123', body);
    });

    await runOutRetries();

    expect(result.current.isStalled).toBe(true);
    expect(result.current.pendingCount).toBe(1);
    expect(result.current.rejection).toBeNull();
  });

  it('멈춘 뒤에는 더 던지지 않는다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === '/production/production-results',
          respond: (request: Request) => {
            sent.push(request);

            return jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 });
          },
        },
      ]),
    });

    act(() => {
      result.current.enqueue('900123', body);
    });

    await runOutRetries();
    const sentSoFar = sent.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(retryDelayOf(MAX_AUTO_ATTEMPTS) * 3);
    });

    expect(sent).toHaveLength(sentSoFar);
  });

  it('사람이 다시 보내라고 하면 멈춤이 풀리고 다시 나간다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch([
        {
          match: (request: Request) =>
            new URL(request.url).pathname === '/production/production-results',
          respond: (request: Request) => {
            sent.push(request);

            return jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 });
          },
        },
      ]),
    });

    act(() => {
      result.current.enqueue('900123', body);
    });

    await runOutRetries();
    const sentSoFar = sent.length;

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
