import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { noteServerAnswered, noteServerSilent } from '../online-status';
import { ApiRequestError } from '../request';
import { OutboxProvider, useOutbox } from './context';
import type { OutboxDraft } from './queue';
import type { OutboxTransport } from './send';

const store = vi.hoisted(() => new Map<string, string>());

const refuse = vi.hoisted(() => ({ key: null as string | null, removeKey: null as string | null }));

const writes = vi.hoisted(() => ({ gate: null as Promise<void> | null }));

const reads = vi.hoisted(() => ({
  rejectedGate: null as Promise<void> | null,
  queueFails: false,
}));

vi.mock('../local-store', () => ({
  readLocal: async (key: string) => {
    if (key === 'outbox' && reads.queueFails) {
      throw new Error('보관소를 읽지 못했습니다');
    }

    if (key === 'outbox-rejected' && reads.rejectedGate !== null) {
      await reads.rejectedGate;
    }

    return store.get(key) ?? null;
  },
  writeLocal: async (key: string, value: string) => {
    if (key === refuse.key) {
      throw new Error('보관소가 거절했습니다');
    }

    if (writes.gate !== null) {
      await writes.gate;
    }

    store.set(key, value);
  },
  removeLocal: (key: string) => {
    if (key === refuse.removeKey) {
      return Promise.reject(new Error('보관소가 거절했습니다'));
    }

    store.delete(key);
    return Promise.resolve();
  },
}));

const draft = (key: string): OutboxDraft => ({
  label: '생산 실적',
  idempotencyKey: key,
  method: 'POST',
  path: '/production/results',
  body: {},
  occurredAt: '2026-09-01T00:00:00.000Z',
  confirmation: 'immediate',
});

const unreachable: OutboxTransport = () => Promise.reject(new ApiRequestError({ kind: 'network' }));

const mount = (send: OutboxTransport = unreachable) =>
  renderHook(() => useOutbox(), {
    wrapper: ({ children }) => <OutboxProvider send={send}>{children}</OutboxProvider>,
  });

beforeEach(() => {
  store.clear();
  refuse.key = null;
  refuse.removeKey = null;
  writes.gate = null;
  reads.rejectedGate = null;
  reads.queueFails = false;
});

describe('outbox', () => {
  it('처음 큐를 읽지 못하면 pendingCountNow 는 null 로 남고 화면은 빈 목록이다', async () => {
    reads.queueFails = true;
    const { result } = mount();

    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(result.current.pending).toBe(0);
    expect(result.current.pendingCountNow()).toBeNull();
  });

  it('첫 읽기가 실패해도 다음 읽기가 성공하면 업데이트할 수 있다', async () => {
    reads.queueFails = true;
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.pendingCountNow()).toBeNull();

    reads.queueFails = false;
    await act(async () => {
      await result.current.flush();
    });

    expect(result.current.pendingCountNow()).toBe(0);
  });

  it('첫 읽기가 실패한 뒤 담기가 성공하면 그 건수를 센다', async () => {
    reads.queueFails = true;
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));

    reads.queueFails = false;
    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    expect(result.current.pendingCountNow()).toBe(1);
  });

  it('저장하는 동안에도 pendingCountNow 가 저장 중인 건을 센다', async () => {
    const { result } = mount();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(result.current.pendingCountNow()).toBe(0);

    let open: () => void = () => undefined;
    writes.gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let saving: Promise<void> = Promise.resolve();
    act(() => {
      saving = result.current.enqueue(draft('k-1'));
    });

    expect(result.current.pendingCountNow()).toBe(1);

    await act(async () => {
      open();
      await saving;
    });

    expect(result.current.pendingCountNow()).toBe(1);
  });

  it('초기 로딩 중에 담은 건을 잃지 않는다', async () => {
    let release: () => void = () => undefined;
    reads.rejectedGate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const seen: { pending: number; countNow: number | null }[] = [];
    const { result } = renderHook(
      () => {
        const outbox = useOutbox();
        if (outbox.loaded) {
          seen.push({ pending: outbox.pending, countNow: outbox.pendingCountNow() });
        }
        return outbox;
      },
      {
        wrapper: ({ children }) => <OutboxProvider send={unreachable}>{children}</OutboxProvider>,
      },
    );

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });
    expect(result.current.loaded).toBe(false);

    await act(async () => {
      release();
      await Promise.resolve();
    });

    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(seen[0]).toEqual({ pending: 1, countNow: 1 });
    expect(seen.every((each) => each.pending === 1 && each.countNow === 1)).toBe(true);
  });

  it('pendingCountNow 는 읽기 전엔 null, 담은 직후엔 새 건수를 동기로 낸다', async () => {
    const { result } = mount();
    const before = result.current.pendingCountNow();
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(before).toBeNull();
    expect(result.current.pendingCountNow()).toBe(0);

    const countNow = result.current.pendingCountNow;
    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    expect(countNow()).toBe(1);
  });

  it('담긴 건수를 상시 낸다', async () => {
    const { result } = mount();

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    expect(result.current.pending).toBe(1);
  });

  it('담기는 통신이 끝나기를 기다리지 않는다', async () => {
    const { result } = mount(() => new Promise<void>(() => undefined));

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    expect(result.current.pending).toBe(1);
  });

  it('동시에 담아도 한 건도 잃지 않는다', async () => {
    const { result } = mount();

    await act(async () => {
      await Promise.all([
        result.current.enqueue(draft('k-1')),
        result.current.enqueue(draft('k-2')),
        result.current.enqueue(draft('k-3')),
      ]);
    });

    expect(result.current.pending).toBe(3);
  });

  it('보내는 도중에 담긴 것을 지우지 않는다', async () => {
    let release: (() => void) | null = null;
    const seen: string[] = [];
    const send: OutboxTransport = (entry) => {
      seen.push(entry.idempotencyKey);

      if (entry.idempotencyKey !== 'k-1') {
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    await act(async () => {
      const sending = result.current.flush();
      await result.current.enqueue(draft('k-2'));
      release?.();
      await sending;
    });

    expect(seen).toEqual(['k-1', 'k-2']);
    expect(result.current.pending).toBe(0);
  });

  it('보내는 도중에 담은 건도 그 부름이 끝나기 전에 보낸다', async () => {
    let release: (() => void) | null = null;
    const seen: string[] = [];
    const send: OutboxTransport = (entry) => {
      seen.push(entry.idempotencyKey);

      if (entry.idempotencyKey !== 'k-1') {
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        release = resolve;
      });
    };
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    await act(async () => {
      const first = result.current.flush();
      await result.current.enqueue(draft('k-2'));

      const second = result.current.flush();

      release?.();

      await Promise.all([first, second]);
    });

    expect(seen).toContain('k-2');
    expect(result.current.pending).toBe(0);
  });

  it('겹쳐 보내라 해도 같은 건을 두 번 보내지 않는다', async () => {
    const seen: string[] = [];
    let reachable = false;
    const send: OutboxTransport = (entry) => {
      if (!reachable) {
        return Promise.reject(new ApiRequestError({ kind: 'network' }));
      }
      seen.push(entry.idempotencyKey);
      return Promise.resolve();
    };
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    reachable = true;
    await act(async () => {
      await Promise.all([result.current.flush(), result.current.flush()]);
    });

    expect(seen).toEqual(['k-1']);
  });

  it('앱을 다시 띄워도 담긴 것이 남아 있다', async () => {
    const first = mount();
    await act(async () => {
      await first.result.current.enqueue(draft('k-1'));
    });

    const again = mount();

    await waitFor(() => {
      expect(again.result.current.pending).toBe(1);
    });
  });

  it('보낸 만큼 건수가 줄고 큐가 비워진다', async () => {
    const { result } = mount(() => Promise.resolve());

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
      await result.current.enqueue(draft('k-2'));
    });

    await act(async () => {
      await result.current.flush();
    });

    expect(result.current.pending).toBe(0);
    expect(store.get('outbox')).toBe('[]');
  });

  it('보낸 건의 응답을 멱등 키로 읽는다 — 보내지 않은 키는 없다', async () => {
    const { result } = mount((entry) => Promise.resolve({ echoed: entry.idempotencyKey }));

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });
    await act(async () => {
      await result.current.flush();
    });

    expect(result.current.responseOf('k-1')).toEqual({ echoed: 'k-1' });
    expect(result.current.responseOf('k-2')).toBeUndefined();
  });

  it('닿지 못하면 담긴 채로 남는다', async () => {
    const send: OutboxTransport = () => Promise.reject(new ApiRequestError({ kind: 'network' }));
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    let outcome: string | undefined;
    await act(async () => {
      outcome = (await result.current.flush())?.outcome;
    });

    expect(outcome).toBe('unreachable');
    expect(result.current.pending).toBe(1);
  });

  it('거부된 건은 큐에서 빠진다', async () => {
    const send: OutboxTransport = () =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 409 }));
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    await waitFor(() => {
      expect(result.current.pending).toBe(0);
    });
  });

  it('거부된 건을 큐 밖에 남긴다', async () => {
    const send: OutboxTransport = () =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 }));
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    await waitFor(() => {
      expect(result.current.rejected).toHaveLength(1);
    });
    expect(result.current.rejected[0]?.entry.label).toBe('생산 실적');
    expect(result.current.rejected[0]?.error).toEqual({ kind: 'http', status: 422 });
  });

  it('보관소가 큐 저장을 거절해도 되돌아온 건은 남는다', async () => {
    const send: OutboxTransport = () =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 }));

    store.set('outbox', JSON.stringify([{ ...draft('k-1'), id: 'e-1' }]));
    refuse.key = 'outbox';

    const { result } = mount(send);

    await waitFor(() => {
      expect(result.current.rejected).toHaveLength(1);
    });
  });

  it('앱을 다시 띄워도 되돌아온 건이 남아 있다', async () => {
    const send: OutboxTransport = () =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 }));
    const first = mount(send);

    await act(async () => {
      await first.result.current.enqueue(draft('k-1'));
    });
    await waitFor(() => {
      expect(first.result.current.rejected).toHaveLength(1);
    });

    const again = mount(send);

    await waitFor(() => {
      expect(again.result.current.rejected).toHaveLength(1);
    });
  });

  it('닿지 못한 건은 되돌아온 것으로 세지 않는다', async () => {
    const { result } = mount();

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    await act(async () => {
      await result.current.flush();
    });

    expect(result.current.rejected).toHaveLength(0);
    expect(result.current.pending).toBe(1);
  });

  it('내린 건은 다시 띄워도 돌아오지 않는다', async () => {
    const send: OutboxTransport = () =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 }));
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });
    await waitFor(() => {
      expect(result.current.rejected).toHaveLength(1);
    });

    const id = result.current.rejected[0]?.entry.id ?? '';
    await act(async () => {
      await result.current.dismissRejected(id);
    });

    expect(result.current.rejected).toHaveLength(0);

    const again = mount(send);
    await waitFor(() => {
      expect(again.result.current.pending).toBe(0);
    });
    expect(again.result.current.rejected).toHaveLength(0);
  });

  it('앱을 다시 띄우면 남아 있던 것을 스스로 보낸다', async () => {
    const first = mount();
    await act(async () => {
      await first.result.current.enqueue(draft('k-1'));
    });

    const seen: string[] = [];
    const send: OutboxTransport = (entry) => {
      seen.push(entry.idempotencyKey);
      return Promise.resolve();
    };
    const again = mount(send);

    await waitFor(() => {
      expect(seen).toEqual(['k-1']);
    });
    expect(again.result.current.pending).toBe(0);
  });

  it('연결이 돌아오면 스스로 보낸다', async () => {
    const seen: string[] = [];
    let reachable = false;
    const send: OutboxTransport = (entry) => {
      if (!reachable) {
        return Promise.reject(new ApiRequestError({ kind: 'network' }));
      }
      seen.push(entry.idempotencyKey);
      return Promise.resolve();
    };
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
      await result.current.flush();
    });

    expect(result.current.pending).toBe(1);

    reachable = true;
    await act(async () => {
      window.dispatchEvent(new Event('online'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await waitFor(() => {
      expect(seen).toEqual(['k-1']);
    });
  });

  it('서버에 다시 닿으면 스스로 보낸다', async () => {
    const seen: string[] = [];
    let reachable = false;
    const send: OutboxTransport = (entry) => {
      if (!reachable) {
        return Promise.reject(new ApiRequestError({ kind: 'network' }));
      }
      seen.push(entry.idempotencyKey);
      return Promise.resolve();
    };
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
      await result.current.flush();
      noteServerSilent();
    });

    expect(result.current.pending).toBe(1);
    expect(seen).toEqual([]);

    reachable = true;
    await act(async () => {
      noteServerAnswered();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await waitFor(() => {
      expect(seen).toEqual(['k-1']);
    });
    await waitFor(() => {
      expect(result.current.pending).toBe(0);
    });
  });

  it('화면이 다시 앞으로 나오면 스스로 보낸다', async () => {
    const seen: string[] = [];
    let reachable = false;
    const send: OutboxTransport = (entry) => {
      if (!reachable) {
        return Promise.reject(new ApiRequestError({ kind: 'network' }));
      }
      seen.push(entry.idempotencyKey);
      return Promise.resolve();
    };
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    expect(result.current.pending).toBe(1);

    reachable = true;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    await waitFor(() => {
      expect(seen).toEqual(['k-1']);
    });
  });

  it('버리면 담긴 것도 되돌아온 것도 남지 않는다', async () => {
    const send: OutboxTransport = () =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 }));
    const { result } = mount(send);

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });
    await waitFor(() => {
      expect(result.current.rejected).toHaveLength(1);
    });

    await act(async () => {
      await result.current.enqueue(draft('k-2'));
    });

    await act(async () => {
      await result.current.discardAll();
    });

    expect(result.current.pending).toBe(0);
    expect(result.current.rejected).toHaveLength(0);
    expect(store.get('outbox')).toBe('[]');
    expect(store.get('outbox-rejected')).toBe('[]');
  });

  it('보내는 중에 버리면 그 회차의 결과가 되살아나지 않는다', async () => {
    let release = (): void => {};
    const inFlight = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started: string[] = [];
    const send: OutboxTransport = (entry) => {
      started.push(entry.idempotencyKey);
      return inFlight.then(() => Promise.reject(new ApiRequestError({ kind: 'network' })));
    };

    store.set(
      'outbox',
      JSON.stringify([
        { ...draft('k-1'), id: 'e-1' },
        { ...draft('k-2'), id: 'e-2' },
      ]),
    );

    const { result } = mount(send);

    await waitFor(() => {
      expect(started).toEqual(['k-1']);
    });

    await act(async () => {
      await result.current.discardAll();
    });
    expect(store.get('outbox')).toBe('[]');

    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(store.get('outbox')).toBe('[]');
    expect(result.current.pending).toBe(0);
    expect(result.current.rejected).toHaveLength(0);
  });

  it('버리다 걸리면 보내는 중인 회차의 판정을 버리지 않는다', async () => {
    let release = (): void => {};
    const inFlight = new Promise<void>((resolve) => {
      release = resolve;
    });
    const started: string[] = [];
    const send: OutboxTransport = (entry) => {
      started.push(entry.idempotencyKey);
      return inFlight.then(() =>
        Promise.reject(new ApiRequestError({ kind: 'http', status: 422 })),
      );
    };

    store.set('outbox', JSON.stringify([{ ...draft('k-1'), id: 'e-1' }]));

    const { result } = mount(send);

    await waitFor(() => {
      expect(started).toEqual(['k-1']);
    });

    refuse.key = 'outbox-rejected';
    await act(async () => {
      await expect(result.current.discardAll()).rejects.toThrow();
    });

    refuse.key = null;
    await act(async () => {
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(result.current.rejected).toHaveLength(1);
  });

  it('읽지 못해 옮겨 둔 큐 원본도 버린다', async () => {
    store.set('outbox-broken', '망가진 큐');
    const { result } = mount();

    await act(async () => {
      await result.current.discardAll();
    });

    expect(store.has('outbox-broken')).toBe(false);
  });

  it('읽지 못해 옮겨 둔 되돌아온 목록 원본도 버린다', async () => {
    store.set('outbox-rejected-broken', '망가진 목록');
    const { result } = mount();

    await act(async () => {
      await result.current.discardAll();
    });

    expect(store.has('outbox-rejected-broken')).toBe(false);
  });

  it('옮겨 둔 원본을 못 지워도 버리기는 끝난다', async () => {
    store.set('outbox-broken', '망가진 큐');
    const { result } = mount();

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    refuse.removeKey = 'outbox-broken';
    await act(async () => {
      await result.current.discardAll();
    });

    expect(result.current.pending).toBe(0);
    expect(store.get('outbox')).toBe('[]');
  });

  it('되돌아온 목록 원본을 못 지워도 버리기는 끝난다', async () => {
    store.set('outbox-rejected-broken', '망가진 목록');
    const { result } = mount();

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    refuse.removeKey = 'outbox-rejected-broken';
    await act(async () => {
      await result.current.discardAll();
    });

    expect(result.current.pending).toBe(0);
    expect(store.get('outbox')).toBe('[]');
  });

  it('버리기가 도는 중에 시작한 회차는 자기 판정을 지킨다', async () => {
    const { result } = mount(() =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 })),
    );

    await waitFor(() => {
      expect(result.current.loaded).toBe(true);
    });

    let release = (): void => {};
    writes.gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    await act(async () => {
      const discarding = result.current.discardAll();

      await Promise.resolve();

      const enqueuing = result.current.enqueue(draft('k-1'));
      const flushing = result.current.flush();

      writes.gate = null;
      release();
      await Promise.all([discarding, enqueuing, flushing]);
    });

    expect(result.current.rejected).toHaveLength(1);
  });

  it('버린 뒤에는 그 멱등키를 되돌아온 것으로 답하지 않는다', async () => {
    const { result } = mount(() =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 })),
    );

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });
    await waitFor(() => {
      expect(result.current.isRejected('k-1')).toBe(true);
    });

    await act(async () => {
      await result.current.discardAll();
    });

    expect(result.current.isRejected('k-1')).toBe(false);
  });

  it('빈 큐를 보내면 아무 결과도 내지 않는다', async () => {
    const { result } = mount();

    let value: unknown;
    await act(async () => {
      value = await result.current.flush();
    });

    expect(value).toBeNull();
  });
});

describe('서버 오류를 받은 기록', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const serverError = (status: number) =>
    Promise.reject(new ApiRequestError({ kind: 'http', status }));

  const pass = async (ms: number) => {
    let left = ms;
    do {
      const step = Math.min(left, 1_000);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(step);
      });
      left -= step;
    } while (left > 0);
  };

  const mountLoaded = async (send: OutboxTransport) => {
    const mounted = mount(send);
    await pass(0);
    expect(mounted.result.current.loaded).toBe(true);
    return mounted;
  };

  const enqueueAndFlush = async (
    { result }: Awaited<ReturnType<typeof mountLoaded>>,
    ...drafts: OutboxDraft[]
  ) => {
    await act(async () => {
      for (const each of drafts) await result.current.enqueue(each);
      await result.current.flush();
    });
  };

  it('전송 대기에 남고 5초 뒤 같은 멱등 키로 다시 보낸다', async () => {
    const seen: string[] = [];
    const mounted = await mountLoaded((entry) => {
      seen.push(entry.idempotencyKey);
      return seen.length === 1 ? serverError(503) : Promise.resolve();
    });
    await enqueueAndFlush(mounted, draft('k-1'));

    expect(mounted.result.current.pending).toBe(1);
    expect(mounted.result.current.rejected).toHaveLength(0);

    await pass(4_999);
    expect(seen).toEqual(['k-1']);

    await pass(1);
    expect(seen).toEqual(['k-1', 'k-1']);
    expect(mounted.result.current.pending).toBe(0);
    expect(mounted.result.current.rejected).toHaveLength(0);
  });

  it('여섯 번 이상 실패하고 2분이 지나면 전송 실패로 넘기고 다른 묶음을 보낸다', async () => {
    const startedAt = Date.now();
    const failedAt: number[] = [];
    const sent: string[] = [];
    const mounted = await mountLoaded((entry) => {
      if (entry.batchId === 'move-1') {
        failedAt.push(Date.now() - startedAt);
        return serverError(500);
      }
      sent.push(entry.idempotencyKey);
      return Promise.resolve();
    });
    await enqueueAndFlush(
      mounted,
      { ...draft('out'), batchId: 'move-1' },
      { ...draft('in'), batchId: 'move-1' },
      { ...draft('other'), batchId: 'move-2' },
    );

    await pass(139_999);
    expect(mounted.result.current.pending).toBe(3);
    expect(mounted.result.current.rejected).toHaveLength(0);

    await pass(1);
    expect(failedAt).toEqual([0, 5_000, 10_000, 20_000, 40_000, 80_000, 140_000]);
    expect(mounted.result.current.isRejected('out')).toBe(true);
    expect(mounted.result.current.isRejected('in')).toBe(true);
    expect(sent).toEqual(['other']);
    expect(mounted.result.current.pending).toBe(0);
  });

  it('짧은 시간에 여러 번 보내도 포기하지 않는다', async () => {
    const send = vi.fn<OutboxTransport>(() => serverError(500));
    const mounted = await mountLoaded(send);
    await enqueueAndFlush(mounted, draft('k-1'));

    for (let count = 1; count < 10; count += 1) {
      await pass(1_000);
      await enqueueAndFlush(mounted);
    }

    expect(send.mock.calls.length).toBeGreaterThanOrEqual(10);
    expect(mounted.result.current.pending).toBe(1);
    expect(mounted.result.current.rejected).toHaveLength(0);
  });

  it('2분이 지났어도 여섯 번 실패하기 전에는 포기하지 않는다', async () => {
    const mounted = await mountLoaded(() => serverError(500));
    await enqueueAndFlush(mounted, draft('k-1'));

    vi.setSystemTime(Date.now() + 600_000);
    await enqueueAndFlush(mounted);

    expect(mounted.result.current.pending).toBe(1);
    expect(mounted.result.current.rejected).toHaveLength(0);
  });

  it('연결이 끊겨 멈춘 기록은 타이머로 다시 보내지 않는다', async () => {
    const send = vi.fn<OutboxTransport>(unreachable);
    const mounted = await mountLoaded(send);
    await enqueueAndFlush(mounted, draft('k-1'));

    await pass(300_000);

    expect(send).toHaveBeenCalledTimes(1);
    expect(mounted.result.current.pending).toBe(1);
  });

  it('연결이 한 번 끊기면 횟수와 시각을 처음부터 다시 센다', async () => {
    let disconnected = false;
    const send = vi.fn<OutboxTransport>((entry) =>
      disconnected ? unreachable(entry) : serverError(500),
    );
    const mounted = await mountLoaded(send);
    await enqueueAndFlush(mounted, draft('k-1'));
    await pass(80_000);
    expect(send).toHaveBeenCalledTimes(6);

    disconnected = true;
    await enqueueAndFlush(mounted);
    await pass(60_000);
    expect(send).toHaveBeenCalledTimes(7);

    disconnected = false;
    await enqueueAndFlush(mounted);
    expect(mounted.result.current.pending).toBe(1);
    expect(mounted.result.current.rejected).toHaveLength(0);

    await pass(5_000);
    expect(send).toHaveBeenCalledTimes(9);
    await pass(134_999);
    expect(mounted.result.current.rejected).toHaveLength(0);
    await pass(1);
    expect(mounted.result.current.rejected).toHaveLength(1);
  });

  it('보관소가 저장을 거절해도 다시 보낸다', async () => {
    const send = vi.fn<OutboxTransport>(() => serverError(503));
    const mounted = await mountLoaded(send);
    await act(async () => {
      await mounted.result.current.enqueue(draft('k-1'));
    });

    refuse.key = 'outbox';
    await act(async () => {
      await expect(mounted.result.current.flush()).rejects.toThrow();
    });
    await pass(5_000);

    expect(send).toHaveBeenCalledTimes(2);
  });

  it('화면을 내리면 더 보내지 않는다', async () => {
    const send = vi.fn<OutboxTransport>(() => serverError(503));
    const mounted = await mountLoaded(send);
    await enqueueAndFlush(mounted, draft('k-1'));

    mounted.unmount();
    await pass(300_000);

    expect(send).toHaveBeenCalledTimes(1);
  });
});
