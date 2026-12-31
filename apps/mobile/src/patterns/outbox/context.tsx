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

import type { ApiError } from '@omf-mes/api-client';

import { removeLocal } from '../local-store';
import { useServerReachable } from '../online-status';
import { workWarehouse } from '../work-warehouse';
import {
  OUTBOX_BROKEN_KEY,
  appendEntry,
  dropUnusedBodies,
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

export type HandledElsewhereRule = (entry: OutboxEntry, error: ApiError) => boolean;

export interface Outbox {
  loaded: boolean;
  pending: number;
  pendingCountNow: () => number | null;
  pendingBytes: number;
  rejected: RejectedRecord[];
  countPending: (label: string) => number;
  pendingOf: (label: string) => OutboxEntry[];
  pendingEntries: OutboxEntry[];
  enqueue: (draft: OutboxDraft) => Promise<void>;
  flush: () => Promise<FlushResult | null>;
  isRejected: (idempotencyKey: string) => boolean;
  rejectionOf: (idempotencyKey: string) => ApiError | null;
  responseOf: (idempotencyKey: string) => unknown;
  handledElsewhere: OutboxEntry[];
  dismissHandledElsewhere: () => void;
  dismissRejected: (...ids: string[]) => Promise<void>;
  discardAll: () => Promise<void>;
}

const OutboxContext = createContext<Outbox | null>(null);

const EMPTY_ENTRIES: OutboxEntry[] = [];

export const RECENT_RESPONSES = 200;

const RECENT_UNRECORDED = 20;

const RETRY_MIN_MS = 5_000;

const RETRY_MAX_MS = 60_000;

const GIVE_UP_ATTEMPTS = 6;

const GIVE_UP_AFTER_MS = 120_000;

interface ServerErrorStreak {
  idempotencyKey: string;
  attempts: number;
  firstFailedAt: number;
}

const retryDelayOf = ({ firstFailedAt }: ServerErrorStreak): number =>
  Math.min(RETRY_MAX_MS, Math.max(RETRY_MIN_MS, Date.now() - firstFailedAt));

export interface OutboxProviderProps {
  send: OutboxTransport;
  isHandledElsewhere?: HandledElsewhereRule;
  children: ReactNode;
}

export const OutboxProvider = ({ send, isHandledElsewhere, children }: OutboxProviderProps) => {
  const [entries, setEntries] = useState<OutboxEntry[]>([]);
  const [rejected, setRejected] = useState<RejectedRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const queuedNow = useRef<number | null>(null);
  const loadedNow = useRef(false);
  const savingNow = useRef(0);
  const [responses, setResponses] = useState<ReadonlyMap<string, unknown>>(new Map());
  const discarded = useRef(0);

  const rejectedRef = useRef<RejectedRecord[]>([]);

  const [handledElsewhere, setHandledElsewhere] = useState<OutboxEntry[]>([]);
  const firstTries = useRef(new Set<string>());
  const unrecorded = useRef<{ idempotencyKey: string; error: ApiError }[]>([]);

  const turn = useRef<Promise<unknown>>(Promise.resolve());

  const sending = useRef<Promise<FlushResult | null> | null>(null);

  const serverErrorStreak = useRef<ServerErrorStreak | null>(null);
  const [retry, setRetry] = useState<{ delayMs: number } | null>(null);

  const inTurn = useCallback(<T,>(task: () => Promise<T>): Promise<T> => {
    const next = turn.current.then(task, task);
    turn.current = next.catch(() => undefined);
    return next;
  }, []);

  useEffect(() => {
    let cancelled = false;

    const queued = inTurn(async () => {
      const stored = await readQueue().catch(() => null);

      if (!cancelled && stored !== null) {
        queuedNow.current = stored.length;
        setEntries(stored);
      }

      if (stored !== null) {
        await dropUnusedBodies(stored).catch(() => undefined);
      }
    });

    void Promise.all([queued, readRejected().catch(() => [])]).then(([, returned]) => {
      if (!cancelled) {
        rejectedRef.current = returned;
        setRejected(returned);
        loadedNow.current = true;
        setLoaded(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [inTurn]);

  const enqueue = useCallback(
    async (draft: OutboxDraft) => {
      const warehouseId = workWarehouse.forNewWork();
      savingNow.current += 1;
      firstTries.current.add(draft.idempotencyKey);

      try {
        await inTurn(async () => {
          const stored = await readQueue();
          const next = appendEntry(
            stored,
            warehouseId === null ? draft : { ...draft, warehouseId },
          );

          await writeQueue(next);
          queuedNow.current = next.length;
          setEntries(next);
        });
      } finally {
        savingNow.current -= 1;
      }
    },
    [inTurn],
  );

  const runFlush = useCallback(async (): Promise<FlushResult | null> => {
    let generation = 0;
    const stored = await inTurn(async () => {
      generation = discarded.current;
      const read = await readQueue();

      if (queuedNow.current === null) {
        queuedNow.current = read.length;
        setEntries(read);
      }

      return read;
    });

    if (stored.length === 0) {
      serverErrorStreak.current = null;
      setRetry(null);
      return null;
    }

    let stoppedBy: ServerErrorStreak | null = null;
    const result = await flushQueue(stored, send, ({ idempotencyKey }) => {
      const previous = serverErrorStreak.current;
      const streak =
        previous?.idempotencyKey === idempotencyKey
          ? { ...previous, attempts: previous.attempts + 1 }
          : { idempotencyKey, attempts: 1, firstFailedAt: Date.now() };
      const givesUp =
        streak.attempts >= GIVE_UP_ATTEMPTS &&
        Date.now() - streak.firstFailedAt >= GIVE_UP_AFTER_MS;

      stoppedBy = givesUp ? null : streak;
      return !givesUp;
    });

    serverErrorStreak.current = stoppedBy;
    setRetry(stoppedBy === null ? null : { delayMs: retryDelayOf(stoppedBy) });

    if (result.responses.size > 0) {
      setResponses((previous) => {
        const merged = [...previous, ...result.responses];

        return new Map(merged.slice(Math.max(0, merged.length - RECENT_RESPONSES)));
      });
    }

    await inTurn(async () => {
      if (discarded.current !== generation) {
        return;
      }

      const attempted = new Set(stored.map((entry) => entry.id));
      const latest = await readQueue();
      const arrived = latest.filter((entry) => !attempted.has(entry.id));
      const next = [...result.remaining, ...arrived];

      const broken = brokenBatchesOf(result.rejected);
      const orphans = next.flatMap((entry) => {
        const error = entry.batchId === undefined ? undefined : broken.get(entry.batchId);

        return error === undefined ? [] : [{ entry, error, cascaded: true }];
      });
      const quiet = result.rejected.filter(
        ({ entry, error, cascaded }) => !cascaded && isHandledElsewhere?.(entry, error) === true,
      );
      const waited = quiet
        .map(({ entry }) => entry)
        .filter((entry) => !firstTries.current.has(entry.idempotencyKey));
      for (const entry of stored) firstTries.current.delete(entry.idempotencyKey);
      if (waited.length > 0) setHandledElsewhere((previous) => [...previous, ...waited]);
      unrecorded.current = [
        ...unrecorded.current,
        ...quiet.map(({ entry, error }) => ({ idempotencyKey: entry.idempotencyKey, error })),
      ].slice(-RECENT_UNRECORDED);
      const returned = [...result.rejected.filter((each) => !quiet.includes(each)), ...orphans];
      const orphaned = new Set(orphans.map((each) => each.entry.id));

      if (returned.length > 0) {
        const kept = appendRejected(await readRejected(), returned, new Date().toISOString());

        await writeRejected(kept);
        rejectedRef.current = kept;
        setRejected(kept);
      }

      const remaining = next.filter((entry) => !orphaned.has(entry.id));

      await writeQueue(remaining);
      queuedNow.current = remaining.length;
      setEntries(remaining);
    });

    return result;
  }, [inTurn, isHandledElsewhere, send]);

  const dismissHandledElsewhere = useCallback(() => {
    setHandledElsewhere([]);
  }, []);

  const dismissRejected = useCallback(
    async (...ids: string[]) => {
      await inTurn(async () => {
        const next = dropRejected(await readRejected(), ids);

        await writeRejected(next);
        rejectedRef.current = next;
        setRejected(next);
      });
    },
    [inTurn],
  );

  const discardAll = useCallback(async () => {
    await inTurn(async () => {
      await writeQueue([]);
      await writeRejected([]);
      await removeLocal(OUTBOX_BROKEN_KEY).catch(() => undefined);
      await removeLocal(OUTBOX_REJECTED_BROKEN_KEY).catch(() => undefined);
      discarded.current += 1;
      rejectedRef.current = [];
      queuedNow.current = 0;
      setEntries([]);
      setRejected([]);
      setHandledElsewhere([]);
    });
  }, [inTurn]);

  const rejectionOf = useCallback(
    (idempotencyKey: string) =>
      rejectedRef.current.find((record) => record.entry.idempotencyKey === idempotencyKey)?.error ??
      unrecorded.current.find((each) => each.idempotencyKey === idempotencyKey)?.error ??
      null,
    [],
  );

  const isRejected = useCallback(
    (idempotencyKey: string) => rejectionOf(idempotencyKey) !== null,
    [rejectionOf],
  );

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

  useEffect(() => {
    if (retry === null) {
      return;
    }

    const timer = setTimeout(() => {
      void flushRef.current().catch(() => undefined);
    }, retry.delayMs);

    return () => {
      clearTimeout(timer);
    };
  }, [retry]);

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

  const pendingCountNow = useCallback(
    () =>
      loadedNow.current && queuedNow.current !== null
        ? queuedNow.current + savingNow.current
        : null,
    [],
  );

  const value = useMemo(
    () => ({
      loaded,
      pendingCountNow,
      responseOf,
      pending: loaded ? entries.length : 0,
      pendingBytes,
      countPending,
      pendingOf,
      pendingEntries: loaded ? entries : EMPTY_ENTRIES,
      rejected,
      isRejected,
      rejectionOf,
      enqueue,
      flush,
      handledElsewhere,
      dismissHandledElsewhere,
      dismissRejected,
      discardAll,
    }),
    [
      pendingCountNow,
      responseOf,
      countPending,
      pendingOf,
      discardAll,
      handledElsewhere,
      dismissHandledElsewhere,
      dismissRejected,
      enqueue,
      isRejected,
      rejectionOf,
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
