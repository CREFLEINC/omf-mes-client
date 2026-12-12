import type { ApiClient } from '@omf-mes/api-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { createLocalKey } from '../../patterns/local-key';
import { MAX_AUTO_ATTEMPTS, isRejected, retryDelayOf } from '../../patterns/outbox-policy';
import type { ApiError } from '@omf-mes/api-client';
import { createIdempotencyKey } from '@omf-mes/api-client';

import { runRequest, toApiError } from '../../patterns/request';
import type { HoldDirection } from './codes';
import type {
  WorkOrderHoldCreate,
  WorkOrderResumeCreate,
  WorkSessionEndCreate,
  WorkSessionEventCreate,
} from './types';

type Client = ApiClient['client'];

export type OutboxKind = 'work-order-hold' | 'work-order-resume' | 'session-event' | 'session-end';

export interface OutboxEntry {
  idempotencyKey: string;
  kind: OutboxKind;
  groupId: string;
  direction: HoldDirection;
  workSessionId: number;
  workOrderId: number;
  workerNo: string;
  body: WorkOrderHoldCreate | WorkOrderResumeCreate | WorkSessionEventCreate | WorkSessionEndCreate;
}

export type OutboxDraft = Omit<OutboxEntry, 'idempotencyKey' | 'groupId'>;

export const STORAGE_KEY = 'omf-mes.work-hold-register.outbox';

const isSessionEventBody = (body: Record<string, unknown>): boolean =>
  typeof body.eventTypeCode === 'string' && typeof body.occurredAt === 'string';

const isLegacyEventType = (value: unknown): value is 'STOP' | 'RESUME' =>
  value === 'STOP' || value === 'RESUME';

const KINDS: readonly OutboxKind[] = [
  'work-order-hold',
  'work-order-resume',
  'session-event',
  'session-end',
];

export const normalizeEntry = (value: unknown): OutboxEntry | null => {
  if (typeof value !== 'object' || value === null) return null;

  const entry = value as Record<string, unknown>;
  const { idempotencyKey, workSessionId, workerNo, body } = entry;

  if (typeof idempotencyKey !== 'string' || idempotencyKey === '') return null;
  if (typeof workSessionId !== 'number') return null;
  if (typeof workerNo !== 'string' || workerNo === '') return null;
  if (typeof body !== 'object' || body === null) return null;

  const fields = body as Record<string, unknown>;
  const kind = KINDS.find((candidate) => candidate === entry.kind);

  if (kind === undefined) {
    if (!isSessionEventBody(fields)) return null;
    if (!isLegacyEventType(fields.eventTypeCode)) return null;

    return {
      idempotencyKey,
      kind: 'session-event',
      groupId: idempotencyKey,
      direction: fields.eventTypeCode,
      workSessionId,
      workOrderId: 0,
      workerNo,
      body: fields as unknown as WorkSessionEventCreate,
    };
  }

  const isWorkOrderCall = kind === 'work-order-hold' || kind === 'work-order-resume';

  if (isWorkOrderCall && typeof entry.workOrderId !== 'number') return null;
  if (kind === 'session-event' && !isSessionEventBody(fields)) return null;
  if (kind === 'session-end' && typeof fields.endedAt !== 'string') return null;
  if (isWorkOrderCall && typeof fields.occurredAt !== 'string') return null;

  if (
    kind === 'work-order-hold' &&
    (typeof fields.reasonCode !== 'string' || fields.reasonCode === '')
  ) {
    return null;
  }

  const direction = entry.direction;
  if (direction !== 'STOP' && direction !== 'RESUME' && direction !== 'END') return null;

  if (kind === 'session-event' && fields.eventTypeCode !== direction) return null;
  if (kind === 'work-order-hold' && direction !== 'STOP') return null;
  if (kind === 'work-order-resume' && direction !== 'RESUME') return null;
  if (kind === 'session-end' && direction !== 'END') return null;

  return {
    idempotencyKey,
    kind,
    groupId: typeof entry.groupId === 'string' ? entry.groupId : idempotencyKey,
    direction,
    workSessionId,
    workOrderId: typeof entry.workOrderId === 'number' ? entry.workOrderId : 0,
    workerNo,
    body: fields as OutboxEntry['body'],
  };
};

const readStored = (): OutboxEntry[] => {
  try {
    const raw = globalThis.localStorage.getItem(STORAGE_KEY);
    if (raw === null) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.flatMap((one) => {
      const entry = normalizeEntry(one);

      return entry === null ? [] : [entry];
    });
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

const postEntry = async (client: Client, entry: OutboxEntry): Promise<void> => {
  const header = {
    'Idempotency-Key': entry.idempotencyKey,
    'X-Worker-No': entry.workerNo,
  } as const;

  if (entry.kind === 'work-order-hold') {
    await runRequest(() =>
      client.POST('/production/work-orders/{workOrderId}:hold', {
        params: { path: { workOrderId: entry.workOrderId }, header },
        body: entry.body as WorkOrderHoldCreate,
      }),
    );

    return;
  }

  if (entry.kind === 'work-order-resume') {
    await runRequest(() =>
      client.POST('/production/work-orders/{workOrderId}:resume', {
        params: { path: { workOrderId: entry.workOrderId }, header },
        body: entry.body as WorkOrderResumeCreate,
      }),
    );

    return;
  }

  if (entry.kind === 'session-end') {
    await runRequest(() =>
      client.POST('/production/work-sessions/{workSessionId}:end', {
        params: { path: { workSessionId: entry.workSessionId }, header },
        body: entry.body as WorkSessionEndCreate,
      }),
    );

    return;
  }

  await runRequest(() =>
    client.POST('/production/work-sessions/{workSessionId}/events', {
      params: { path: { workSessionId: entry.workSessionId }, header },
      body: entry.body as WorkSessionEventCreate,
    }),
  );
};

export interface Outbox {
  pendingCount: number;
  sentCount: number;
  lastQueuedType: HoldDirection | null;
  lastSentType: HoldDirection | null;
  isOnline: boolean;
  enqueueGroup: (drafts: readonly OutboxDraft[]) => void;
  rejection: ApiError | null;
  clearRejection: () => void;
  isStalled: boolean;
  retryNow: () => void;
}

export const useWorkHoldOutbox = (): Outbox => {
  const { client } = useApiClient();

  const [entries, setEntries] = useState<OutboxEntry[]>(readStored);
  const [rejection, setRejection] = useState<ApiError | null>(null);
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

  const [sentTick, setSentTick] = useState(0);
  const [lastSentType, setLastSentType] = useState<HoldDirection | null>(null);

  const pendingWrite = useRef<OutboxEntry[] | null>(null);

  useEffect(() => {
    if (pendingWrite.current === null) return;

    writeStored(pendingWrite.current);
    pendingWrite.current = null;
  });

  const attempts = useRef(new Map<string, number>());
  const [isStalled, setIsStalled] = useState(false);
  const stalledByRejection = useRef(false);
  const resumeAfterRejection = useCallback((): void => {
    if (!stalledByRejection.current) return;
    stalledByRejection.current = false;
    attempts.current.clear();
    setIsStalled(false);
  }, []);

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

        let sent = false;
        let dropGroup = false;

        try {
          await postEntry(client, entry);
          sent = true;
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

          setRejection(toApiError(error));
          setIsStalled(true);
          stalledByRejection.current = true;
          dropGroup = true;
        }

        attempts.current.delete(entry.idempotencyKey);
        if (sent) {
          setSentTick((tick) => tick + 1);
          setLastSentType(entry.direction);
        }
        setEntries((prev) => {
          const next = prev.filter((one) =>
            dropGroup ? one.groupId !== entry.groupId : one.idempotencyKey !== entry.idempotencyKey,
          );
          pendingWrite.current = next;

          return next;
        });
      } finally {
        draining.current = false;
      }
    })();
  }, [client, entries, isOnline, isStalled, retryTick]);

  const enqueueGroup = useCallback(
    (drafts: readonly OutboxDraft[]): void => {
      if (drafts.length === 0) return;

      const groupId = createLocalKey();
      const queued = drafts.map((draft) => ({
        idempotencyKey: createIdempotencyKey(),
        groupId,
        ...draft,
      }));

      setRejection(null);
      resumeAfterRejection();
      setEntries((prev) => {
        const next = [...prev, ...queued];
        pendingWrite.current = next;

        return next;
      });
    },
    [resumeAfterRejection],
  );

  const clearRejection = useCallback((): void => {
    setRejection(null);
    resumeAfterRejection();
  }, [resumeAfterRejection]);

  const retryNow = useCallback((): void => {
    attempts.current.clear();
    stalledByRejection.current = false;
    setIsStalled(false);
    setRetryTick((tick) => tick + 1);
  }, []);

  return {
    pendingCount: entries.length,
    sentCount: sentTick,
    lastQueuedType: entries.at(-1)?.direction ?? null,
    lastSentType,
    isOnline,
    enqueueGroup,
    rejection,
    clearRejection,
    isStalled,
    retryNow,
  };
};
