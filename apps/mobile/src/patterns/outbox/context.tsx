import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { removeLocal } from '../local-store';
import { useServerReachable } from '../online-status';
import {
  OUTBOX_BROKEN_KEY,
  appendEntry,
  readQueue,
  writeQueue,
  type OutboxDraft,
  type OutboxEntry,
} from './queue';
import {
  OUTBOX_REJECTED_BROKEN_KEY,
  appendRejected,
  brokenBatchesOf,
  dropRejected,
  readRejected,
  writeRejected,
  type RejectedRecord,
} from './rejected';
import { flushQueue, type FlushResult, type OutboxTransport } from './send';

export interface Outbox {
  /**
   * 큐를 보관소에서 읽어 왔는가.
   *
   * 읽기 전에는 담긴 것이 없는 것과 구별되지 않는다. 담긴 것을 셈에 넣어 쓰기를 막는 화면은
   * 그 사이에 안 한 것으로 보여 같은 것을 다시 적게 된다 - 읽기 전에는 막아 둔다.
   */
  loaded: boolean;
  /** 아직 서버에 닿지 못한 건수. 상시 표시가 즉시 성공 표시의 전제다. */
  pending: number;
  /**
   * 담긴 파일이 차지하는 크기.
   *
   * 사진처럼 큰 것을 담는 화면이 더 받아도 되는지 정할 때 쓴다. 화면이 자기 것만 세면
   * 보고를 마칠 때마다 셈이 처음으로 돌아가 큐가 끝없이 커진다.
   */
  pendingBytes: number;
  /**
   * 서버가 되돌린 건. 큐에서 빠진 뒤에도 남는다.
   *
   * 못 보낸 건과 한 셈에 넣지 않는다 - 앞엣것은 기다리면 가고 뒤엣것은 기다려도 가지 않는다.
   */
  rejected: RejectedRecord[];
  /**
   * 이 이름으로 담긴 것이 몇 건인가.
   *
   * 미동기 총건수만으로는 화면이 자기 기록을 셀 수 없다. 무엇이 못 갔을 때 무엇이 어긋나는지는
   * 기록의 종류마다 다르고, 그것을 이름으로 말할 수 있는 것은 담은 화면뿐이다.
   */
  countPending: (label: string) => number;
  /**
   * 담겨 있는 건을 그대로 돌려준다.
   *
   * 몇 건인지만으로는 무엇이 담겼는지 알 수 없다. 오프라인에서 화면이 담긴 것을 셈에 넣어야
   * 하는 자리가 있다 - 그러지 않으면 같은 것을 다시 적고 큐에 두 건이 쌓인다.
   */
  pendingOf: (label: string) => OutboxEntry[];
  /**
   * 담겨 있는 건 전부. 담긴 차례대로다.
   *
   * 건수만 보여서는 무엇이 아직 못 갔는지 작업자가 알 수 없다 - 「전송 대기」 목록이 이것을 그린다.
   */
  pendingEntries: OutboxEntry[];
  /** 담고 곧바로 돌아온다. 통신을 기다리지 않는다. */
  enqueue: (draft: OutboxDraft) => Promise<void>;
  /** 보낼 수 있는 만큼 보낸다. 거부된 건을 돌려준다. */
  flush: () => Promise<FlushResult | null>;
  /**
   * 이 멱등키가 되돌아온 건에 있는가.
   *
   * 화면이 스스로 부른 보내기의 결과만 보면 딸려 되돌아간 건을 놓친다 - 그 판정은 셸이 도는
   * 다른 회차에서 내려질 수 있고, 화면은 빈 결과를 받아 담아 두었다고 잘못 말한다.
   */
  isRejected: (idempotencyKey: string) => boolean;
  /**
   * 보낸 건의 서버 응답 — 멱등 키로 찾는다. 이 단말이 켜진 뒤 보낸 것만, 최근 것부터 `RECENT_RESPONSES` 개까지.
   *
   * ⭐ 연결이 돌아와 저절로 보낸 건(창 · 연결 이벤트)의 결과를 화면이 읽는 길이다 — 응답이 화면의 다음 그림을
   *    정하는 쓰기(005 M-01-01 입하 받기: 어느 입하 LOT 에 들어갔는가)가 쓴다. 없으면 `undefined`.
   */
  responseOf: (idempotencyKey: string) => unknown;
  /** 되돌아온 건 하나를 목록에서 내린다. 사람이 보고 정리한 뒤다. */
  dismissRejected: (id: string) => Promise<void>;
  /** 등록을 풀 때 담긴 것과 되돌아온 것을 모두 버린다. */
  discardAll: () => Promise<void>;
}

const OutboxContext = createContext<Outbox | null>(null);

/* 읽기 전에 돌려줄 빈 목록. 매번 새 배열을 만들면 받는 쪽의 의존 비교가 늘 바뀐 것으로 본다. */
const EMPTY_ENTRIES: OutboxEntry[] = [];

/** 기억해 둘 최근 응답 수 — 오래된 것부터 버린다. */
export const RECENT_RESPONSES = 200;

export interface OutboxProviderProps {
  send: OutboxTransport;
  children: ReactNode;
}

export const OutboxProvider = ({ send, children }: OutboxProviderProps) => {
  const [entries, setEntries] = useState<OutboxEntry[]>([]);
  const [rejected, setRejected] = useState<RejectedRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [responses, setResponses] = useState<ReadonlyMap<string, unknown>>(new Map());
  /* 버린 횟수. 보내는 중에 버려졌는지를 회차가 알아보는 표식이다. */
  const discarded = useRef(0);

  /*
   * 되돌아온 건을 상태와 별도로 붙잡아 둔다. 판정을 묻는 자리는 비동기 처리기 안이라 그 시점의
   * 상태 값은 이미 낡아 있다.
   */
  const rejectedRef = useRef<RejectedRecord[]>([]);

  /*
   * 큐를 만지는 일은 읽고 고쳐 쓰는 세 걸음이라 겹치면 나중 것이 먼저 것을 덮는다. 화면 둘이
   * 같이 담거나 보내는 중에 담기면 그 자리에서 한 건이 사라지고, 사라진 것은 보이지 않는다.
   */
  const turn = useRef<Promise<unknown>>(Promise.resolve());

  /*
   * 보내는 동안에는 큐를 잡지 않으므로, 그 사이에 다시 보내라 하면 같은 건이 두 번 나간다.
   * 서버가 멱등키로 흡수해도 보낸 건수가 거짓이 되고 왕복이 두 배가 된다.
   */
  const sending = useRef<Promise<FlushResult | null> | null>(null);

  const inTurn = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = turn.current.then(task, task);
    turn.current = next.catch(() => undefined);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;

    void Promise.all([readQueue().catch(() => []), readRejected().catch(() => [])]).then(
      ([stored, returned]) => {
        if (!cancelled) {
          setEntries(stored);
          rejectedRef.current = returned;
          setRejected(returned);
          setLoaded(true);
        }
      },
    );

    return () => {
      cancelled = true;
    };
  }, []);

  const enqueue = useCallback(
    async (draft: OutboxDraft) => {
      await inTurn(async () => {
        const stored = await readQueue();
        const next = appendEntry(stored, draft);

        await writeQueue(next);
        setEntries(next);
      });
    },
    [inTurn],
  );

  const runFlush = useCallback(async (): Promise<FlushResult | null> => {
    /*
     * 이 회차가 어느 세대의 큐를 보고 있는가. 보내는 동안 턴을 놓으므로 그 사이에 등록이
     * 풀려 큐가 버려질 수 있고, 그때 결과를 그대로 쓰면 버린 것이 통째로 되살아난다.
     *
     * 큐를 읽는 것과 같은 슬롯에서 뜬다. 밖에서 뜨면 버리기가 이미 시작됐지만 아직 세대를
     * 올리지 않은 틈이 생겨, 버리기와 무관한 회차가 자기 것이 아닌 세대를 지고 판정을 버린다.
     */
    let generation = 0;
    const stored = await inTurn(() => {
      generation = discarded.current;
      return readQueue();
    });

    if (stored.length === 0) {
      return null;
    }

    /*
     * 보내는 동안에는 큐를 잡지 않는다. 잡고 있으면 통신이 끝날 때까지 담을 수 없어, 작업자가
     * 그 사이에 한 일이 어디에도 남지 않는다.
     */
    const result = await flushQueue(stored, send);

    if (result.responses.size > 0) {
      setResponses((previous) => {
        const merged = [...previous, ...result.responses];

        return new Map(merged.slice(Math.max(0, merged.length - RECENT_RESPONSES)));
      });
    }

    await inTurn(async () => {
      /* 버린 뒤에 끝난 회차다. 결과를 쓰면 작업자가 사라졌다고 들은 것이 되돌아온다. */
      if (discarded.current !== generation) {
        return;
      }

      const attempted = new Set(stored.map((entry) => entry.id));
      const latest = await readQueue();
      // 보내려던 것 밖에 있는 것은 그 사이에 담긴 것이다. 결과로 덮으면 그 건이 사라진다.
      const arrived = latest.filter((entry) => !attempted.has(entry.id));
      const next = [...result.remaining, ...arrived];

      /*
       * 보내는 사이에 담긴 딸림 건은 이번 목록에 없어 판정을 받지 못했다. 그대로 두면 다음
       * 회차에 혼자 나가는데, 그 건은 앞 건의 결과를 이미 싣고 있다 - 여기서 함께 되돌린다.
       */
      const broken = brokenBatchesOf(result.rejected);
      const orphans = next.flatMap((entry) => {
        const error = entry.batchId === undefined ? undefined : broken.get(entry.batchId);

        return error === undefined ? [] : [{ entry, error, cascaded: true }];
      });
      const returned = [...result.rejected, ...orphans];
      const orphaned = new Set(orphans.map((each) => each.entry.id));

      /*
       * 되돌아온 건을 큐에서 빼기 전에 남긴다. 큐를 먼저 쓰면 그 사이에 보관소가 거절할 때
       * 큐에서도 빠지고 어디에도 남지 않는다 - 이 순서면 남는 것은 같은 건이 큐에 한 번 더
       * 남는 것뿐이고, 그것은 다음 회차에 다시 판정을 받는다.
       */
      if (returned.length > 0) {
        const kept = appendRejected(await readRejected(), returned, new Date().toISOString());

        await writeRejected(kept);
        rejectedRef.current = kept;
        setRejected(kept);
      }

      const remaining = next.filter((entry) => !orphaned.has(entry.id));

      await writeQueue(remaining);
      setEntries(remaining);
    });

    return result;
  }, [inTurn, send]);

  const dismissRejected = useCallback(
    async (id: string) => {
      await inTurn(async () => {
        const next = dropRejected(await readRejected(), id);

        await writeRejected(next);
        rejectedRef.current = next;
        setRejected(next);
      });
    },
    [inTurn],
  );

  /**
   * 담긴 것과 되돌아온 것을 모두 버린다. 기기 등록을 풀 때만 부른다.
   *
   * 등록을 풀면 이 기록들은 갈 곳을 잃는다 - 어느 단말이 만든 것인가를 지고 있는데 그 단말이
   * 사라지고, 다음 등록은 다른 단말일 수 있다. 남겨 두면 토큰 없이 나가 401 로 되돌아오고,
   * 그 사유는 서버가 그 기록에 대해 내린 판정이 아니라 우리가 등록을 푼 결과다.
   */
  const discardAll = useCallback(async () => {
    await inTurn(async () => {
      await writeQueue([]);
      await writeRejected([]);
      /*
       * 읽지 못해 옮겨 둔 원본도 버린다. 앱이 되읽지는 않지만 그 안에 이 단말이 만든 기록이
       * 그대로 있어, 남겨 두면 다음 등록이 앞 단말의 기록을 물려받는다.
       *
       * 여기서 걸려도 멈추지 않는다. 아무도 되읽지 않는 자리라, 정작 중요한 큐 비우기가
       * 끝난 뒤에 이것 때문에 장부 정리를 통째로 되돌리면 화면이 보관소와 어긋난 채 남는다.
       */
      await removeLocal(OUTBOX_BROKEN_KEY).catch(() => undefined);
      await removeLocal(OUTBOX_REJECTED_BROKEN_KEY).catch(() => undefined);
      /*
       * 다 버린 뒤에 세대를 올린다. 먼저 올리면 보관소가 거절해 버리지 못한 회차도 진행 중인
       * 보내기의 판정을 버리게 해, 서버가 내린 판정이 어디에도 남지 않는다.
       */
      discarded.current += 1;
      rejectedRef.current = [];
      setEntries([]);
      setRejected([]);
    });
  }, [inTurn]);

  const isRejected = useCallback(
    (idempotencyKey: string) =>
      rejectedRef.current.some((record) => record.entry.idempotencyKey === idempotencyKey),
    [],
  );

  /*
   * 도는 회차에 합류시키지 않고 뒤에 잇는다. 그 회차의 목록은 담기 전에 떠진 것이라 방금 담은
   * 건이 들어 있지 않다 - 합류시키면 보낸 적 없는 건이 보냈다는 결과를 받고, 화면은 되돌릴 수
   * 없는 쓰기에 그 거짓을 붙인다. 겹쳐 보내지 않는다는 약속은 그대로다.
   */
  const flush = useCallback((): Promise<FlushResult | null> => {
    const inFlight = sending.current;
    const started = inFlight === null ? runFlush() : inFlight.then(runFlush, runFlush);

    sending.current = started;

    void started
      .catch(() => null)
      .then(() => {
        if (sending.current === started) {
          sending.current = null;
        }
      });

    return started;
  }, [runFlush]);

  /*
   * 보내기를 부르는 자리가 화면마다 흩어지면 어느 화면도 열지 않은 동안 큐가 갇힌다. 셸이
   * 스스로 보낸다.
   *
   * 연결 사건만으로는 모자란다. 기기가 무선에 붙어 있는데 서버만 죽었다 살아나면 그 사건이
   * 아예 오지 않아 큐가 앱을 켜 둔 내내 갇힌다. 화면이 다시 앞으로 나오는 것도 신호로 쓴다 -
   * 단말을 내려놓았다 집어 드는 것이 현장에서 가장 흔한 재시도 시점이다.
   *
   * 서버에 「다시 닿음」(앱바 「서버 연결 오류」 → 「온라인」) 신호도 계기로 쓴다 — 연결 사건 직후 첫 시도가
   * 망이 덜 붙어 실패하면 그 뒤 계기가 없어, 「연결되면 저절로 보냅니다」라 해 놓고 [지금 보내기]로만 나갔다
   * (실증 U15 2026-12-06, omf-all-around#440). 조회 캐시의 `useRefetchOnRegain` 과 같은 신호다.
   *
   * 되풀이해 두드리지는 않는다. 못 닿는 동안 계속 보내면 배터리만 쓴다 — 「다시 닿음」은 셸의 상태 확인이
   * 내는 신호라 새 타이머를 두지 않는다.
   */
  const flushRef = useRef(flush);
  flushRef.current = flush;

  useEffect(() => {
    if (!loaded) {
      return;
    }

    const attempt = () => {
      void flushRef.current().catch(() => undefined);
    };

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        attempt();
      }
    };

    attempt();
    window.addEventListener('online', attempt);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.removeEventListener('online', attempt);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [loaded]);

  const reachable = useServerReachable();
  const reachableBefore = useRef(reachable);

  useEffect(() => {
    const regained = !reachableBefore.current && reachable;
    reachableBefore.current = reachable;

    if (loaded && regained) {
      void flushRef.current().catch(() => undefined);
    }
  }, [loaded, reachable]);

  const pendingBytes = loaded
    ? entries.reduce((total, entry) => total + (entry.file?.data.length ?? 0), 0)
    : 0;

  const countPending = useCallback(
    (label: string) => (loaded ? entries.filter((entry) => entry.label === label).length : 0),
    [entries, loaded],
  );

  const pendingOf = useCallback(
    (label: string) => (loaded ? entries.filter((entry) => entry.label === label) : []),
    [entries, loaded],
  );

  const responseOf = useCallback(
    (idempotencyKey: string) => responses.get(idempotencyKey),
    [responses],
  );

  const value = useMemo(
    () => ({
      loaded,
      responseOf,
      pending: loaded ? entries.length : 0,
      pendingBytes,
      countPending,
      pendingOf,
      pendingEntries: loaded ? entries : EMPTY_ENTRIES,
      rejected,
      isRejected,
      enqueue,
      flush,
      dismissRejected,
      discardAll,
    }),
    [
      responseOf,
      countPending,
      pendingOf,
      discardAll,
      dismissRejected,
      enqueue,
      isRejected,
      entries,
      flush,
      loaded,
      pendingBytes,
      rejected,
    ],
  );

  return <OutboxContext value={value}>{children}</OutboxContext>;
};

export const useOutbox = (): Outbox => {
  const outbox = use(OutboxContext);

  if (outbox === null) {
    throw new Error('useOutbox는 OutboxProvider 안에서만 쓸 수 있습니다.');
  }

  return outbox;
};
