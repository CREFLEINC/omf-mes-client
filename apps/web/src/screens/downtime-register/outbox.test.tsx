import type { components } from '@omf-mes/api-client';
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_AUTO_ATTEMPTS, retryDelayOf } from '../../patterns/outbox-policy';
import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { EQUIPMENT_ID, WORKER_NO } from './fixtures';
import { useOutbox } from './outbox';

type DowntimeCreate = components['schemas']['DowntimeCreate'];

const body = (overrides: Partial<DowntimeCreate> = {}): DowntimeCreate => ({
  equipmentId: EQUIPMENT_ID,
  reasonCode: 'MOLD_CHANGE',
  startedAt: '2026-08-11T14:20:00+09:00',
  ...overrides,
});

beforeEach(() => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  vi.useRealTimers();
});

describe('useOutbox — 끝나지 않는 장애에서 멈추되 담긴 것은 남긴다', () => {
  const unavailable = (sent?: Request[]): StubRoute[] => [
    {
      match: (request: Request) => new URL(request.url).pathname === '/maintenance/downtimes',
      respond: (request: Request) => {
        sent?.push(request);

        return jsonResponse({ message: '잠시 뒤 다시' }, { status: 503 });
      },
    },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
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
      result.current.enqueueCreate(WORKER_NO, body());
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
