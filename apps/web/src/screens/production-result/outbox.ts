import type { ApiClient } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { MAX_AUTO_ATTEMPTS, isRejected, retryDelayOf } from '../../patterns/outbox-policy';
import { splitError, type SplitError } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { SAVE_FIELDS } from './queries';
import {
  REJECTED_STORAGE_KEY,
  rejectedResultOf,
  withRejected,
  type RejectedResult,
} from './rejected-results';
import type { ProductionResult, ProductionResultCreate } from './types';

type Client = ApiClient['client'];

export interface OutboxEntry {
  idempotencyKey: string;
  workerNo: string;
  body: ProductionResultCreate;
  enteredGoodQty?: string;
}

export interface Rejection {
  workOrderId: number;
  idempotencyKey: string;
  reason: SplitError;
}

export const STORAGE_KEY = 'omf-mes.production-result.outbox';

export const isSendableEntry = (value: unknown): value is OutboxEntry => {
  if (typeof value !== 'object' || value === null) return false;

  const entry = value as Record<string, unknown>;
  if (typeof entry.idempotencyKey !== 'string' || entry.idempotencyKey === '') return false;
  if (typeof entry.workerNo !== 'string' || entry.workerNo === '') return false;

  const body = entry.body;
  if (typeof body !== 'object' || body === null) return false;

  const fields = body as Record<string, unknown>;

  return (
    typeof fields.workOrderId === 'number' &&
    typeof fields.goodQty === 'number' &&
    typeof fields.uomId === 'number' &&
    typeof fields.occurredAt === 'string'
  );
};

const readEntries = (storageKey: string): OutboxEntry[] => {
  try {
    const raw = globalThis.localStorage.getItem(storageKey);
    if (raw === null) return [];

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter(isSendableEntry) : [];
  } catch {
    return [];
  }
};

const readStored = (): OutboxEntry[] => readEntries(STORAGE_KEY);

const readRejected = (): RejectedResult[] =>
  readEntries(REJECTED_STORAGE_KEY).map((entry) => ({ keepsWorkTime: true, ...entry }));

export const pendingResultCount = (workOrderId: number): number =>
  readStored().filter((entry) => entry.body.workOrderId === workOrderId).length;

const writeStored = (entries: readonly OutboxEntry[], storageKey: string = STORAGE_KEY): void => {
  try {
    globalThis.localStorage.setItem(storageKey, JSON.stringify(entries));
  } catch {}
};

const postEntry = async (client: Client, entry: OutboxEntry): Promise<ProductionResult> =>
  runRequest(() =>
    client.POST('/production/production-results', {
      params: {
        header: {
          'Idempotency-Key': entry.idempotencyKey,
          'X-Worker-No': entry.workerNo,
        },
      },
      body: entry.body,
    }),
  );

export interface EnqueueOptions {
  enteredGoodQty?: string;
  replaces?: readonly string[];
}

export interface Outbox {
  pendingCount: number;
  isOnline: boolean;
  enqueue: (workerNo: string, body: ProductionResultCreate, options?: EnqueueOptions) => string;
  rejection: Rejection | null;
  rejected: readonly RejectedResult[];
  clearRejection: () => void;
  isStalled: boolean;
  retryNow: () => void;
  isPendingForLot: (lotId: number) => boolean;
  isPendingForNewLot: (workOrderId: number) => boolean;
}

export interface OutboxOptions {
  onApplied?: (entry: OutboxEntry, result: ProductionResult) => void;
}

export const useOutbox = (options: OutboxOptions = {}): Outbox => {
  const { client } = useApiClient();

  const [entries, setEntries] = useState<OutboxEntry[]>(readStored);
  const [rejection, setRejection] = useState<Rejection | null>(null);
  const [rejected, setRejected] = useState<RejectedResult[]>(readRejected);
  const [isOnline, setIsOnline] = useState(() => globalThis.navigator.onLine);
  const onAppliedRef = useRef(options.onApplied);
  onAppliedRef.current = options.onApplied;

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

        let applied: ProductionResult | null = null;

        try {
          applied = await postEntry(client, entry);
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

          const apiError = toApiError(error);
          setRejection({
            workOrderId: entry.body.workOrderId,
            idempotencyKey: entry.idempotencyKey,
            reason: splitError(apiError, SAVE_FIELDS, undefined),
          });
          setRejected((prev) => {
            const next = withRejected(prev, rejectedResultOf(entry, apiError));
            writeStored(next, REJECTED_STORAGE_KEY);

            return next;
          });
        }

        attempts.current.delete(entry.idempotencyKey);
        setEntries((prev) => {
          const next = prev.filter((one) => one.idempotencyKey !== entry.idempotencyKey);
          writeStored(next);

          return next;
        });

        if (applied !== null) onAppliedRef.current?.(entry, applied);
      } finally {
        draining.current = false;
      }
    })();
  }, [client, entries, isOnline, isStalled, retryTick]);

  const enqueue = useCallback(
    (
      workerNo: string,
      body: ProductionResultCreate,
      { enteredGoodQty, replaces = [] }: EnqueueOptions = {},
    ): string => {
      setRejection(null);
      const idempotencyKey = createIdempotencyKey();
      setEntries((prev) => {
        const next = [
          ...prev,
          {
            idempotencyKey,
            workerNo,
            body,
            ...(enteredGoodQty === undefined ? {} : { enteredGoodQty }),
          },
        ];
        writeStored(next);

        return next;
      });
      if (replaces.length > 0) {
        setRejected((prev) => {
          const next = prev.filter((one) => !replaces.includes(one.idempotencyKey));
          writeStored(next, REJECTED_STORAGE_KEY);

          return next;
        });
      }

      return idempotencyKey;
    },
    [],
  );

  const clearRejection = useCallback((): void => {
    setRejection(null);
  }, []);

  const retryNow = useCallback((): void => {
    attempts.current.clear();
    setIsStalled(false);
    setRetryTick((tick) => tick + 1);
  }, []);

  const isPendingForLot = useCallback(
    (lotId: number): boolean =>
      entries.some((entry) =>
        entry.body.lotAllocations?.some((allocation) => allocation.lotId === lotId),
      ),
    [entries],
  );

  const isPendingForNewLot = useCallback(
    (workOrderId: number): boolean =>
      entries.some((entry) => entry.body.workOrderId === workOrderId && entry.body.newLot === true),
    [entries],
  );

  return {
    pendingCount: entries.length,
    isOnline,
    enqueue,
    rejection,
    rejected,
    clearRejection,
    isStalled,
    retryNow,
    isPendingForLot,
    isPendingForNewLot,
  };
};
