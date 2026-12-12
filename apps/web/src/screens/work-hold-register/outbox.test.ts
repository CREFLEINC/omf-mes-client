import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { MAX_AUTO_ATTEMPTS, retryDelayOf } from '../../patterns/outbox-policy';
import { createStubFetch, jsonResponse, renderHookWithProviders } from '../../test/api-harness';
import { WORK_ORDER_ID, WORK_SESSION_ID, WORKER_NO } from './fixtures';
import {
  STORAGE_KEY,
  normalizeEntry,
  useWorkHoldOutbox,
  type OutboxDraft,
  type OutboxEntry,
} from './outbox';

const EVENTS_PATH = `/production/work-sessions/${String(WORK_SESSION_ID)}/events`;
const HOLD_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}:hold`;
const RESUME_PATH = `/production/work-orders/${String(WORK_ORDER_ID)}:resume`;
const END_PATH = `/production/work-sessions/${String(WORK_SESSION_ID)}:end`;

const OCCURRED_AT = '2026-09-03T10:30:00+09:00';

const eventBody = {
  eventTypeCode: 'STOP',
  occurredAt: OCCURRED_AT,
  reasonCode: 'MOLD_CHANGE',
} satisfies OutboxEntry['body'];

const target = {
  workOrderId: WORK_ORDER_ID,
  workSessionId: WORK_SESSION_ID,
  workerNo: WORKER_NO,
} as const;

const stopPair: OutboxDraft[] = [
  {
    kind: 'work-order-hold',
    direction: 'STOP',
    ...target,
    body: { reasonCode: 'MOLD_CHANGE', occurredAt: OCCURRED_AT, note: '금형 교체' },
  },
  { kind: 'session-event', direction: 'STOP', ...target, body: eventBody },
];

describe('normalizeEntry — 저장소에서 읽은 값을 믿지 않는다', () => {
  const entry = {
    idempotencyKey: 'key-1',
    kind: 'session-event',
    groupId: 'group-1',
    direction: 'STOP',
    workSessionId: WORK_SESSION_ID,
    workOrderId: WORK_ORDER_ID,
    workerNo: WORKER_NO,
    body: eventBody,
  };

  it('갖출 것을 갖춘 항목은 보낼 수 있다', () => {
    expect(normalizeEntry(entry)).not.toBeNull();
  });

  it('멱등 키가 비면 보내지 않는다 — 재전송이 새 사건이 된다', () => {
    expect(normalizeEntry({ ...entry, idempotencyKey: '' })).toBeNull();
  });

  it('세션 번호가 없으면 보내지 않는다', () => {
    const { workSessionId: _omitted, ...rest } = entry;

    expect(normalizeEntry(rest)).toBeNull();
  });

  it('W/O 층 호출인데 작업지시 번호가 없으면 보내지 않는다', () => {
    const { workOrderId: _omitted, ...rest } = entry;

    expect(normalizeEntry({ ...rest, kind: 'work-order-hold' })).toBeNull();
  });

  it('사번이 없으면 보내지 않는다 — 없으면 서버가 거부한다', () => {
    expect(normalizeEntry({ ...entry, workerNo: '' })).toBeNull();
  });

  it('계약이 필수로 둔 칸이 빠지면 보내지 않는다', () => {
    for (const field of ['eventTypeCode', 'occurredAt']) {
      const broken: Record<string, unknown> = { ...eventBody };
      delete broken[field];

      expect(normalizeEntry({ ...entry, body: broken })).toBeNull();
    }

    expect(normalizeEntry({ ...entry, kind: 'session-end', body: {} })).toBeNull();
  });

  it('W/O 중단인데 사유가 없으면 보내지 않는다', () => {
    const hold = {
      ...entry,
      kind: 'work-order-hold',
      body: { occurredAt: OCCURRED_AT },
    };

    expect(normalizeEntry(hold)).toBeNull();
    expect(
      normalizeEntry({ ...hold, body: { occurredAt: OCCURRED_AT, reasonCode: '' } }),
    ).toBeNull();
    expect(
      normalizeEntry({ ...hold, body: { occurredAt: OCCURRED_AT, reasonCode: 'MOLD_CHANGE' } }),
    ).not.toBeNull();
  });

  it('방향과 본문 유형이 어긋나면 보내지 않는다', () => {
    expect(normalizeEntry({ ...entry, direction: 'RESUME' })).toBeNull();
    expect(
      normalizeEntry({
        ...entry,
        kind: 'session-end',
        direction: 'STOP',
        body: { endedAt: OCCURRED_AT },
      }),
    ).toBeNull();
    expect(
      normalizeEntry({
        ...entry,
        kind: 'work-order-resume',
        direction: 'STOP',
        body: { occurredAt: OCCURRED_AT },
      }),
    ).toBeNull();
  });

  it('객체가 아닌 값은 보내지 않는다', () => {
    expect(normalizeEntry(null)).toBeNull();
    expect(normalizeEntry('key-1')).toBeNull();
    expect(normalizeEntry({ ...entry, body: null })).toBeNull();
  });

  describe('지난 판(세션 사건 단건) 항목', () => {
    const legacy = {
      idempotencyKey: 'legacy-1',
      workSessionId: WORK_SESSION_ID,
      workerNo: WORKER_NO,
      body: eventBody,
    };

    it('세션 사건 한 건으로 읽어 그대로 보낸다', () => {
      expect(normalizeEntry(legacy)).toMatchObject({
        kind: 'session-event',
        direction: 'STOP',
        groupId: 'legacy-1',
      });
    });

    it('계약이 필수로 둔 칸이 빠진 지난 판 항목은 보내지 않는다', () => {
      expect(normalizeEntry({ ...legacy, body: {} })).toBeNull();
      expect(normalizeEntry({ ...legacy, body: { eventTypeCode: 'STOP' } })).toBeNull();
      expect(normalizeEntry({ ...legacy, body: { occurredAt: OCCURRED_AT } })).toBeNull();
    });

    it('지난 판이 담은 적 없는 유형은 보내지 않는다', () => {
      for (const eventTypeCode of ['END', 'START', 'CONTROL_OVERRIDE', 'stop']) {
        expect(
          normalizeEntry({ ...legacy, body: { eventTypeCode, occurredAt: OCCURRED_AT } }),
        ).toBeNull();
      }
    });

    it('재개였던 항목은 재개 방향으로 읽는다', () => {
      expect(
        normalizeEntry({
          ...legacy,
          body: { eventTypeCode: 'RESUME', occurredAt: OCCURRED_AT },
        }),
      ).toMatchObject({ direction: 'RESUME' });
    });
  });
});

describe('useWorkHoldOutbox', () => {
  const alwaysUnavailable = [
    {
      match: () => true,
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

  const enqueueStop = (result: { current: ReturnType<typeof useWorkHoldOutbox> }): void => {
    act(() => {
      result.current.enqueueGroup(stopPair);
    });
  };

  const recording = (sent: Request[], status = 201) => [
    {
      match: () => true,
      respond: (request: Request) => {
        sent.push(request);

        return jsonResponse({}, { status });
      },
    },
  ];

  it('중단 한 번이 W/O 층·세션 사건 순서로 나간다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent)),
    });

    enqueueStop(result);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(sent.map((request) => new URL(request.url).pathname)).toEqual([HOLD_PATH, EVENTS_PATH]);
    for (const request of sent) {
      expect(request.headers.get('X-Worker-No')).toBe(WORKER_NO);
      expect(request.headers.get('Idempotency-Key')).not.toBeNull();
      expect(request.headers.get('If-Match')).toBeNull();
    }
    expect(result.current.pendingCount).toBe(0);
    expect(result.current.sentCount).toBe(2);
  });

  it('한 쌍의 두 건은 멱등 키가 서로 다르다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent)),
    });

    enqueueStop(result);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const keys = sent.map((request) => request.headers.get('Idempotency-Key'));

    expect(new Set(keys).size).toBe(2);
  });

  it('비고는 W/O 중단 본문에 실린다 — 세션 사건에는 실리지 않는다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent)),
    });

    enqueueStop(result);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    const holdBody: unknown = await sent[0]!.json();
    const eventBodySent: unknown = await sent[1]!.json();

    expect(holdBody).toMatchObject({ note: '금형 교체', reasonCode: 'MOLD_CHANGE' });
    expect(eventBodySent).not.toHaveProperty('note');
  });

  it('재개와 종료도 각자의 경로로 나간다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent)),
    });

    act(() => {
      result.current.enqueueGroup([
        {
          kind: 'work-order-resume',
          direction: 'RESUME',
          ...target,
          body: { occurredAt: OCCURRED_AT },
        },
        {
          kind: 'session-event',
          direction: 'RESUME',
          ...target,
          body: { eventTypeCode: 'RESUME', occurredAt: OCCURRED_AT },
        },
      ]);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    act(() => {
      result.current.enqueueGroup([
        { kind: 'session-end', direction: 'END', ...target, body: { endedAt: OCCURRED_AT } },
      ]);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(sent.map((request) => new URL(request.url).pathname)).toEqual([
      RESUME_PATH,
      EVENTS_PATH,
      END_PATH,
    ]);
  });

  it('세션 종료 본문에는 끝 시각만 실린다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent)),
    });

    act(() => {
      result.current.enqueueGroup([
        { kind: 'session-end', direction: 'END', ...target, body: { endedAt: OCCURRED_AT } },
      ]);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(await sent[0]!.json()).toEqual({ endedAt: OCCURRED_AT });
  });

  it('다시 보낼 때도 멱등 키가 같다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent, 503)),
    });

    enqueueStop(result);
    await runOutRetries();

    const keys = new Set(sent.map((request) => request.headers.get('Idempotency-Key')));

    expect(sent.length).toBeGreaterThan(1);
    expect(keys.size).toBe(1);
  });

  it('자동 재전송을 멈춰도 두 건이 큐에 남는다', async () => {
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(alwaysUnavailable),
    });

    enqueueStop(result);
    await runOutRetries();

    expect(result.current.isStalled).toBe(true);
    expect(result.current.pendingCount).toBe(2);
    expect(result.current.rejection).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(retryDelayOf(MAX_AUTO_ATTEMPTS) * 2);
    });

    expect(result.current.pendingCount).toBe(2);
    expect(globalThis.localStorage.getItem(STORAGE_KEY)).toContain('STOP');
  });

  it('사람이 다시 보내라고 하면 멈춤이 풀린다', async () => {
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(alwaysUnavailable),
    });

    enqueueStop(result);
    await runOutRetries();

    await act(async () => {
      result.current.retryNow();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(result.current.isStalled).toBe(false);
    expect(result.current.pendingCount).toBe(2);
  });

  it('거부가 나면 뒤에 담긴 다른 조작을 보내지 않고 멈춘다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent, 409)),
    });

    act(() => {
      result.current.enqueueGroup(stopPair);
      result.current.enqueueGroup([
        {
          kind: 'session-event',
          direction: 'RESUME',
          ...target,
          body: { eventTypeCode: 'RESUME', occurredAt: '2026-09-03T10:40:00+09:00' },
        },
      ]);
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(retryDelayOf(MAX_AUTO_ATTEMPTS) * 2);
    });

    expect(sent).toHaveLength(1);
    expect(result.current.isStalled).toBe(true);
    expect(result.current.pendingCount).toBe(1);
  });

  it('W/O 층이 거부되면 같은 조작의 세션 사건도 함께 내린다', async () => {
    const sent: Request[] = [];
    const { result } = renderHookWithProviders(() => useWorkHoldOutbox(), {
      fetch: createStubFetch(recording(sent, 409)),
    });

    enqueueStop(result);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(sent).toHaveLength(1);
    expect(result.current.pendingCount).toBe(0);
    expect(result.current.rejection).not.toBeNull();

    await act(async () => {
      result.current.retryNow();
      await vi.advanceTimersByTimeAsync(0);
    });

    expect(sent).toHaveLength(1);
  });
});
