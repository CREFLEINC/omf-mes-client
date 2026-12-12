import type { ApiClient, components } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { MAX_AUTO_ATTEMPTS, isRejected, retryDelayOf } from '../../patterns/outbox-policy';
import { runRequest, toApiError } from '../../patterns/request';

type Client = ApiClient['client'];
type DowntimeCreate = components['schemas']['DowntimeCreate'];
type Downtime = components['schemas']['Downtime'];

export type OutboxEntry =
  | { kind: 'create'; idempotencyKey: string; workerNo: string; body: DowntimeCreate }
  | { kind: 'close'; idempotencyKey: string; workerNo: string; downtimeId: number };

const STORAGE_KEY = 'omf-mes.downtime-register.outbox';

const isSendableEntry = (value: unknown): value is OutboxEntry => {
  if (typeof value !== 'object' || value === null) return false;

  const entry = value as Record<string, unknown>;
  if (typeof entry.idempotencyKey !== 'string' || entry.idempotencyKey === '') return false;
  if (typeof entry.workerNo !== 'string' || entry.workerNo === '') return false;

  if (entry.kind === 'close') return typeof entry.downtimeId === 'number';
  if (entry.kind !== 'create') return false;

  const body = entry.body;
  if (typeof body !== 'object' || body === null) return false;

  const fields = body as Record<string, unknown>;

  return (
    typeof fields.equipmentId === 'number' &&
    typeof fields.reasonCode === 'string' &&
    fields.reasonCode !== '' &&
    typeof fields.startedAt === 'string'
  );
};

const readStored = (): OutboxEntry[] => {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter(isSendableEntry) : [];
  } catch {
    return [];
  }
};

const writeStored = (entries: readonly OutboxEntry[]): void => {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
  }
};

const sendEntry = async (client: Client, entry: OutboxEntry): Promise<Downtime> => {
  const header = {
    'Idempotency-Key': entry.idempotencyKey,
    'X-Worker-No': entry.workerNo,
  };

  if (entry.kind === 'close') {
    return runRequest(() =>
      client.POST('/maintenance/downtimes/{downtimeId}:close', {
        params: { path: { downtimeId: entry.downtimeId }, header },
      }),
    );
  }

  return runRequest(() =>
    client.POST('/maintenance/downtimes', { params: { header }, body: entry.body }),
  );
};

export interface OutboxRejection {
  entry: OutboxEntry;
  error: unknown;
}

export interface Outbox {
  pendingCount: number;
  pendingCreates: readonly { idempotencyKey: string; body: DowntimeCreate }[];
  isOnline: boolean;
  enqueueCreate: (workerNo: string, body: DowntimeCreate) => void;
  enqueueClose: (workerNo: string, downtimeId: number) => void;
  accepted: readonly Downtime[];
  rejections: readonly OutboxRejection[];
  clearRejections: () => void;
  isStalled: boolean;
  retryNow: () => void;
}

export const useOutbox = (): Outbox => {
  const { client } = useApiClient();

  const [entries, setEntries] = useState<OutboxEntry[]>(readStored);
  const [accepted, setAccepted] = useState<Downtime[]>([]);
  const [rejections, setRejections] = useState<OutboxRejection[]>([]);
  const [isOnline, setIsOnline] = useState(() => globalThis.navigator.onLine);

  const draining = useRef(false);

  const retryTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (retryTimer.current !== null) globalThis.clearTimeout(retryTimer.current);
    },
    [],
  );

  const [retryTick, setRetryTick] = useState(0);

  const attempts = useRef(new Map<string, number>());
  const [isStalled, setIsStalled] = useState(false);

  useEffect(() => {
    const goOnline = (): void => {
      setIsOnline(true);
      attempts.current.clear();
      setIsStalled(false);
      setRetryTick((tick) => tick + 1);
    };
    const goOffline = (): void => {
      setIsOnline(false);
    };

    globalThis.addEventListener('online', goOnline);
    globalThis.addEventListener('offline', goOffline);

    return () => {
      globalThis.removeEventListener('online', goOnline);
      globalThis.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    if (entries.length === 0 || !isOnline || draining.current || isStalled) return;

    draining.current = true;

    void (async () => {
      try {
        const entry = entries[0];
        if (entry === undefined) return;

        try {
          const recorded = await sendEntry(client, entry);
          setAccepted((prev) => [...prev, recorded]);
        } catch (error) {
          if (!isRejected(error)) {
            const tried = (attempts.current.get(entry.idempotencyKey) ?? 0) + 1;
            attempts.current.set(entry.idempotencyKey, tried);

            if (tried >= MAX_AUTO_ATTEMPTS) {
              setIsStalled(true);

              return;
            }

            if (retryTimer.current !== null) globalThis.clearTimeout(retryTimer.current);

            retryTimer.current = globalThis.setTimeout(() => {
              retryTimer.current = null;
              setRetryTick((tick) => tick + 1);
            }, retryDelayOf(tried));

            return;
          }

          setRejections((prev) => [...prev, { entry, error }]);
        }

        attempts.current.delete(entry.idempotencyKey);
        setEntries((prev) => {
          const next = prev.filter((one) => one.idempotencyKey !== entry.idempotencyKey);
          writeStored(next);

          return next;
        });
      } finally {
        draining.current = false;
      }
    })();
  }, [client, entries, isOnline, isStalled, retryTick]);

  const push = useCallback((entry: OutboxEntry): void => {
    setEntries((prev) => {
      const next = [...prev, entry];
      writeStored(next);

      return next;
    });
  }, []);

  const enqueueCreate = useCallback(
    (workerNo: string, body: DowntimeCreate): void => {
      push({ kind: 'create', idempotencyKey: createIdempotencyKey(), workerNo, body });
    },
    [push],
  );

  const enqueueClose = useCallback(
    (workerNo: string, downtimeId: number): void => {
      push({ kind: 'close', idempotencyKey: createIdempotencyKey(), workerNo, downtimeId });
    },
    [push],
  );

  const clearRejections = useCallback((): void => {
    setRejections([]);
  }, []);

  const retryNow = useCallback((): void => {
    attempts.current.clear();
    setIsStalled(false);
    setRetryTick((tick) => tick + 1);
  }, []);

  return {
    pendingCount: entries.length,
    pendingCreates: entries.flatMap((entry) =>
      entry.kind === 'create' ? [{ idempotencyKey: entry.idempotencyKey, body: entry.body }] : [],
    ),
    isOnline,
    enqueueCreate,
    enqueueClose,
    accepted,
    rejections,
    clearRejections,
    isStalled,
    retryNow,
  };
};
