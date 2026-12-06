import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { noteServerAnswered, noteServerSilent } from '../online-status';
import { ApiRequestError } from '../request';
import { OutboxProvider, useOutbox } from './context';
import type { OutboxDraft } from './queue';
import type { OutboxTransport } from './send';

const store = vi.hoisted(() => new Map<string, string>());

/** 보관소가 특정 자리의 저장을 거절하는 상황을 만든다. */
const refuse = vi.hoisted(() => ({ key: null as string | null, removeKey: null as string | null }));

/** 버리기가 도는 중을 재려면 쓰기를 붙잡을 수 있어야 한다. */
const writes = vi.hoisted(() => ({ gate: null as Promise<void> | null }));

vi.mock('../local-store', () => ({
  readLocal: (key: string) => Promise.resolve(store.get(key) ?? null),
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

/* 셸이 스스로 보내므로 기본은 못 닿는 상태로 둔다 - 그래야 큐에 쌓인 것을 잴 수 있다. */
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
});

describe('outbox', () => {
  it('담긴 건수를 상시 낸다', async () => {
    const { result } = mount();

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    expect(result.current.pending).toBe(1);
  });

  /* 통신을 기다리게 하지 않는 것이 이 부품의 요점이다. */
  /* 통신을 기다리게 하지 않는 것이 이 부품의 요점이다. */
  it('담기는 통신이 끝나기를 기다리지 않는다', async () => {
    const { result } = mount(() => new Promise<void>(() => undefined));

    await act(async () => {
      await result.current.enqueue(draft('k-1'));
    });

    expect(result.current.pending).toBe(1);
  });

  /* 화면 둘이 동시에 담으면 나중 것이 먼저 것을 덮어 한 건이 사라진다. */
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

  /* 보내는 중에 담긴 것을 비우면 방금 담은 기록이 사라진다. */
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

  /*
   * 도는 회차의 목록은 담기 전에 떠진 것이라 방금 담은 건이 없다. 합류시키면 보낸 적 없는 건이
   * 보냈다는 결과를 받고, 화면은 되돌릴 수 없는 쓰기에 그 거짓을 붙인다.
   */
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

  /* 겹쳐 부르면 같은 건을 두 번 보낸다. 서버가 흡수해도 보낸 건수는 거짓이 된다. */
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

  /* 005 M-01-01 — 연결이 돌아와 저절로 보낸 건의 응답을 화면이 멱등 키로 읽는다. */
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

  /* 닿지 못한 것을 지우면 되찾을 자리가 없다. */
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

  /* 큐에서 빠지고 어디에도 남지 않으면, 적은 사람은 기록이 어디로 갔는지 알 수 없다. */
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

  /*
   * 큐를 먼저 비우면, 그 사이에 보관소가 거절할 때 큐에서도 빠지고 어디에도 남지 않는다.
   * 남기는 것이 먼저라야 최악이 같은 건을 큐에 한 번 더 남기는 데서 그친다.
   */
  it('보관소가 큐 저장을 거절해도 되돌아온 건은 남는다', async () => {
    const send: OutboxTransport = () =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 }));

    // 담아 둔 것을 셸이 스스로 보내는 첫 회차에 거절이 걸리게 한다.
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

  /* 닿지 못한 것은 기다리면 간다. 거부와 같은 목록에 넣으면 갈 것을 안 간다고 하는 셈이다. */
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

  /* 어느 화면도 열지 않으면 큐가 갇힌다. 셸이 스스로 보낸다. */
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

  /*
   * 연결 사건 직후 첫 시도가 망이 덜 붙어 실패하면 그 뒤 계기가 없었다(실증 U15, omf-all-around#440).
   * 서버에 다시 닿았다는 신호(셸 상태 확인)에도 보낸다.
   */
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

  /* 서버만 죽었다 살아나면 연결 사건이 오지 않아 큐가 앱을 켜 둔 내내 갇힌다. */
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

  /*
   * 등록을 풀면 이 기록들은 갈 곳을 잃는다. 되돌아온 것까지 함께 버려야 다음 등록이 앞 단말의
   * 실패 목록을 물려받지 않는다.
   */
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

  /*
   * 보내는 동안에는 턴을 놓는다. 그 사이에 등록이 풀리면 회차가 끝나고 자기가 떠 온 목록을
   * 그대로 써서, 버렸다고 들은 것이 통째로 되살아난다 - 그 뒤 토큰 없이 나가 401 로 되돌아온다.
   */
  it('보내는 중에 버리면 그 회차의 결과가 되살아나지 않는다', async () => {
    let release = (): void => {
      /* 통신을 붙잡는 자리는 아래에서 채운다. */
    };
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

  /*
   * 버리다 걸리면 아무것도 버리지 못한 것처럼 이어져야 한다. 세대를 먼저 올리면 그 회차가
   * 진행 중인 보내기의 판정까지 버려, 서버가 내린 판정이 어디에도 남지 않는다.
   */
  it('버리다 걸리면 보내는 중인 회차의 판정을 버리지 않는다', async () => {
    let release = (): void => {
      /* 통신을 붙잡는 자리는 아래에서 채운다. */
    };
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

  /* 읽지 못해 옮겨 둔 원본에도 이 단말이 만든 기록이 그대로 있다. */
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

  /*
   * 되읽지 않는 자리를 못 지웠다고 장부 정리를 되돌리지 않는다. 되돌리면 큐는 이미 비었는데
   * 화면은 아직 N 건이라 말한다.
   */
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

  /*
   * 세대를 큐 읽기와 같은 슬롯에서 뜬다. 밖에서 뜨면 버리기가 시작됐지만 아직 올리지 않은
   * 틈에 든 회차가 자기 것이 아닌 세대를 지고, 서버가 내린 판정을 버린다.
   */
  it('버리기가 도는 중에 시작한 회차는 자기 판정을 지킨다', async () => {
    const { result } = mount(() =>
      Promise.reject(new ApiRequestError({ kind: 'http', status: 422 })),
    );

    await waitFor(() => {
      expect(result.current.loaded).toBe(true);
    });

    let release = (): void => {
      /* 버리기를 붙잡는 자리는 아래에서 채운다. */
    };
    writes.gate = new Promise<void>((resolve) => {
      release = resolve;
    });

    await act(async () => {
      /* 버리기가 첫 쓰기에 닿아 멈춘 사이에 담고 보낸다 - 셋이 이 차례로 턴에 선다. */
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

  /* isRejected 가 이 ref 만 본다. 비우지 않으면 버린 건을 계속 되돌아왔다고 답한다. */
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
