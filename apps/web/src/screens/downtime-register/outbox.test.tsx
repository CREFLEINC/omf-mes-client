import type { components } from '@omf-mes/api-client';
import { act, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_AUTO_ATTEMPTS, retryDelayOf } from '../../patterns/outbox-policy';
import {
  createStubFetch,
  jsonResponse,
  renderHookWithProviders,
  type StubRoute,
} from '../../test/api-harness';
import { downtime, EQUIPMENT_ID, WORKER_NO } from './fixtures';
import { useOutbox } from './outbox';

type DowntimeCreate = components['schemas']['DowntimeCreate'];

const STORAGE_KEY = 'omf-mes.downtime-register.outbox';
const DOWNTIMES_PATH = '/maintenance/downtimes';

const body = (overrides: Partial<DowntimeCreate> = {}): DowntimeCreate => ({
  equipmentId: EQUIPMENT_ID,
  reasonCode: 'MOLD_CHANGE',
  startedAt: '2026-08-11T14:20:00+09:00',
  ...overrides,
});

interface Attempt {
  idempotencyKey: string | null;
  workerNo: string | null;
  path: string;
}

const flakyCreateRoute = (
  attempts: Attempt[],
  failCount: number,
): StubRoute & { fetch?: never } => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === DOWNTIMES_PATH,
  respond: (request) => {
    attempts.push({
      idempotencyKey: request.headers.get('Idempotency-Key'),
      workerNo: request.headers.get('X-Worker-No'),
      path: new URL(request.url).pathname,
    });

    if (attempts.length <= failCount) throw new TypeError('Failed to fetch');

    return jsonResponse(downtime(), { status: 201 });
  },
});

const rejectingCreateRoute = (attempts: Attempt[]): StubRoute => ({
  match: (request) => request.method === 'POST' && new URL(request.url).pathname === DOWNTIMES_PATH,
  respond: (request) => {
    attempts.push({
      idempotencyKey: request.headers.get('Idempotency-Key'),
      workerNo: request.headers.get('X-Worker-No'),
      path: new URL(request.url).pathname,
    });

    return jsonResponse(
      { errors: [{ scope: 'screen', code: 'SAMPLE_REJECT', message: '합성 거부' }] },
      { status: 422 },
    );
  },
});

const renderOutbox = (routes: StubRoute[]) =>
  renderHookWithProviders(() => useOutbox(), { fetch: createStubFetch(routes) });

beforeEach(() => {
  Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true });
  globalThis.localStorage.clear();
});

afterEach(() => {
  globalThis.localStorage.clear();
  vi.useRealTimers();
});

describe('useOutbox', () => {
  it('재전송해도 **같은 멱등키**로 나간다 — 키가 바뀌면 한 번의 정지가 여러 건이 된다', async () => {
    const attempts: Attempt[] = [];
    const { result } = renderOutbox([flakyCreateRoute(attempts, 1)]);

    act(() => {
      result.current.enqueueCreate(WORKER_NO, body());
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(1);
    });
    expect(result.current.pendingCount).toBe(1);

    act(() => {
      globalThis.dispatchEvent(new Event('online'));
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(2);
    });

    expect(attempts[0]?.idempotencyKey).toBeTruthy();
    expect(attempts[1]?.idempotencyKey).toBe(attempts[0]?.idempotencyKey);
    expect(attempts[1]?.workerNo).toBe(WORKER_NO);
  });

  it('서버가 거부하면 **그 건만** 내리고 뒤에 쌓인 건은 그대로 보낸다', async () => {
    const attempts: Attempt[] = [];
    const { result } = renderOutbox([rejectingCreateRoute(attempts)]);

    act(() => {
      result.current.enqueueCreate(WORKER_NO, body({ startedAt: '2026-08-11T09:00:00+09:00' }));
      result.current.enqueueCreate(WORKER_NO, body({ startedAt: '2026-08-11T10:00:00+09:00' }));
    });

    await waitFor(() => {
      expect(result.current.rejections).toHaveLength(2);
    });

    expect(attempts).toHaveLength(2);
    expect(result.current.pendingCount).toBe(0);
  });

  it('아직 나가지 않은 건은 새로고침을 넘긴다 — 저장소에 남는다', () => {
    const { result, unmount } = renderOutbox([]);

    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });

    act(() => {
      result.current.enqueueCreate(WORKER_NO, body());
    });

    unmount();

    const stored: unknown = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? '[]');
    expect(Array.isArray(stored) && stored.length === 1).toBe(true);
  });

  it('저장소에 담긴 **모양이 깨진 항목은 보내지 않는다**', async () => {
    globalThis.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([
        { kind: 'create', idempotencyKey: 'k1', workerNo: WORKER_NO, body: { equipmentId: 1 } },
        { kind: 'create', idempotencyKey: '', workerNo: WORKER_NO, body: body() },
        { kind: 'close', idempotencyKey: 'k3', workerNo: WORKER_NO },
      ]),
    );

    const attempts: Attempt[] = [];
    const { result } = renderOutbox([flakyCreateRoute(attempts, 0)]);

    await act(async () => {
      await Promise.resolve();
    });

    expect(result.current.pendingCount).toBe(0);
    expect(attempts).toHaveLength(0);
  });

  it('담은 **순서대로** 보낸다 — 종료가 등록을 앞지르면 없는 구간을 닫으려 든다', async () => {
    const attempts: Attempt[] = [];
    const { result } = renderOutbox([
      flakyCreateRoute(attempts, 0),
      {
        match: (request) =>
          request.method === 'POST' && new URL(request.url).pathname.endsWith(':close'),
        respond: (request) => {
          attempts.push({
            idempotencyKey: request.headers.get('Idempotency-Key'),
            workerNo: request.headers.get('X-Worker-No'),
            path: new URL(request.url).pathname,
          });

          return jsonResponse(downtime());
        },
      },
    ]);

    act(() => {
      result.current.enqueueCreate(WORKER_NO, body());
      result.current.enqueueClose(WORKER_NO, 5201);
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(2);
    });

    expect(attempts[0]?.path).toBe(DOWNTIMES_PATH);
    expect(attempts[1]?.path).toContain(':close');
  });

  it('연결 이벤트가 오지 않아도 **스스로 깨어** 다시 보낸다', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    const attempts: Attempt[] = [];
    const { result } = renderOutbox([flakyCreateRoute(attempts, 1)]);

    act(() => {
      result.current.enqueueCreate(WORKER_NO, body());
    });

    await waitFor(() => {
      expect(attempts).toHaveLength(1);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(retryDelayOf(1) + 100);
    });

    expect(attempts).toHaveLength(2);
    expect(attempts[1]?.idempotencyKey).toBe(attempts[0]?.idempotencyKey);
  });

  it('아직 나가지 않은 등록 건을 멱등키와 함께 낸다 — 오프라인 목록의 이름이 된다', () => {
    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true });

    const { result } = renderOutbox([]);

    act(() => {
      result.current.enqueueCreate(WORKER_NO, body());
    });

    expect(result.current.pendingCreates).toHaveLength(1);
    expect(result.current.pendingCreates[0]?.idempotencyKey).toBeTruthy();
    expect(result.current.pendingCount).toBe(1);
  });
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

  it('자동 재전송을 멈춰도 담긴 것은 큐에 남는다', async () => {
    const { result } = renderHookWithProviders(() => useOutbox(), {
      fetch: createStubFetch(unavailable()),
    });

    act(() => {
      result.current.enqueueCreate(WORKER_NO, body());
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
