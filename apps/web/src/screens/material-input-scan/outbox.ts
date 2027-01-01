import type { ApiClient, components } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { MAX_AUTO_ATTEMPTS, isRejected, retryDelayOf } from '../../patterns/outbox-policy';
import { runRequest, toApiError } from '../../patterns/request';
import type { ScannedMaterial } from './scan';

type Client = ApiClient['client'];
type MaterialConsumptionCreate = components['schemas']['MaterialConsumptionCreate'];
type MaterialConsumption = components['schemas']['MaterialConsumption'];

export interface OutboxEntry {
  idempotencyKey: string;
  workerNo: string;
  body: MaterialConsumptionCreate;
  material?: ScannedMaterial;
}

const STORAGE_KEY = 'omf-mes.material-input-scan.outbox';

const isSendableEntry = (value: unknown): value is OutboxEntry => {
  if (typeof value !== 'object' || value === null) return false;

  const entry = value as Record<string, unknown>;
  if (typeof entry.idempotencyKey !== 'string' || entry.idempotencyKey === '') return false;
  if (typeof entry.workerNo !== 'string' || entry.workerNo === '') return false;

  const body = entry.body;
  if (typeof body !== 'object' || body === null) return false;

  const fields = body as Record<string, unknown>;

  return (
    typeof fields.workOrderId === 'number' &&
    typeof fields.itemId === 'number' &&
    typeof fields.lotId === 'number' &&
    typeof fields.inputQty === 'number' &&
    typeof fields.uomId === 'number' &&
    typeof fields.occurredAt === 'string'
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
  } catch {}
};

export const unsentInputCount = (workOrderId: number): number =>
  readStored().filter((entry) => entry.body.workOrderId === workOrderId).length;

const postEntry = async (client: Client, entry: OutboxEntry): Promise<MaterialConsumption> =>
  runRequest(() =>
    client.POST('/production/material-consumptions', {
      params: {
        header: {
          'Idempotency-Key': entry.idempotencyKey,
          'X-Worker-No': entry.workerNo,
        },
      },
      body: entry.body,
    }),
  );

export interface OutboxRejection {
  entry: OutboxEntry;
  error: unknown;
}

export interface Outbox {
  pendingCount: number;
  isOnline: boolean;
  enqueue: (workerNo: string, body: MaterialConsumptionCreate, material?: ScannedMaterial) => void;
  accepted: readonly MaterialConsumption[];
  rejections: readonly OutboxRejection[];
  clearResults: () => void;
  isStalled: boolean;
  retryNow: () => void;
}

export const useOutbox = (): Outbox => {
  const { client } = useApiClient();

  const [entries, setEntries] = useState<OutboxEntry[]>(readStored);
  const [accepted, setAccepted] = useState<MaterialConsumption[]>([]);
  const [rejections, setRejections] = useState<OutboxRejection[]>([]);
  const [isOnline, setIsOnline] = useState(() => globalThis.navigator.onLine);

  const draining = useRef(false);

  const [retryTick, setRetryTick] = useState(0);

  const retryTimer = useRef<ReturnType<typeof globalThis.setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (retryTimer.current !== null) globalThis.clearTimeout(retryTimer.current);
    },
    [],
  );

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
          const recorded = await postEntry(client, entry);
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

  const enqueue = useCallback(
    (workerNo: string, body: MaterialConsumptionCreate, material?: ScannedMaterial): void => {
      setEntries((prev) => {
        const next = [
          ...prev,
          { idempotencyKey: createIdempotencyKey(), workerNo, body, material },
        ];
        writeStored(next);

        return next;
      });
    },
    [],
  );

  const clearResults = useCallback((): void => {
    setAccepted([]);
    setRejections([]);
  }, []);

  const retryNow = useCallback((): void => {
    attempts.current.clear();
    setIsStalled(false);
    setRetryTick((tick) => tick + 1);
  }, []);

  return {
    pendingCount: entries.length,
    isOnline,
    enqueue,
    accepted,
    rejections,
    clearResults,
    isStalled,
    retryNow,
  };
};
