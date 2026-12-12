import type { ApiClient, components } from '@omf-mes/api-client';
import { useEffect, useRef } from 'react';

import { useApiClient } from './api-context';
import { isRejected } from './outbox-policy';
import { runRequest, toApiError } from './request';

type Client = ApiClient['client'];
type InspectionResultCreate = components['schemas']['InspectionResultCreate'];

interface LegacyQueue<Entry> {
  storageKey: string;
  parse: (value: unknown) => Entry | null;
  send: (client: Client, entry: Entry) => Promise<unknown>;
}

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;

const filled = (value: unknown): value is string => typeof value === 'string' && value !== '';

interface Attributed {
  idempotencyKey: string;
  workerNo: string;
}

const attributionOf = (entry: Record<string, unknown>): Attributed | null =>
  filled(entry.idempotencyKey) && filled(entry.workerNo) && entry.workerNo.trim() !== ''
    ? { idempotencyKey: entry.idempotencyKey, workerNo: entry.workerNo }
    : null;

const headerOf = (entry: Attributed) =>
  ({ 'Idempotency-Key': entry.idempotencyKey, 'X-Worker-No': entry.workerNo }) as const;

interface PqcEntry extends Attributed {
  body: InspectionResultCreate;
}

export const pqcQueue: LegacyQueue<PqcEntry> = {
  storageKey: 'omf-mes.pqc-inspection.outbox',
  parse: (value) => {
    const entry = record(value);
    const body = record(entry?.body);
    const attributed = entry === null ? null : attributionOf(entry);

    if (attributed === null || body === null) return null;

    const numbers = [
      'inspectionRequestId',
      'inspectedQty',
      'acceptedQty',
      'rejectedQty',
      'heldQty',
      'uomId',
    ];

    if (!numbers.every((field) => typeof body[field] === 'number')) return null;
    if (!filled(body.inspectedAt) || !filled(body.statusCode)) return null;

    return { ...attributed, body: body as unknown as InspectionResultCreate };
  },
  send: (client, entry) =>
    runRequest(() =>
      client.POST('/quality/inspection-results', {
        params: { header: { 'Idempotency-Key': entry.idempotencyKey } },
        headers: { 'X-Worker-No': entry.workerNo },
        body: entry.body,
      }),
    ),
};

const readQueue = (storageKey: string): unknown[] => {
  try {
    const raw = globalThis.localStorage.getItem(storageKey);
    const parsed: unknown = raw === null ? [] : JSON.parse(raw);

    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeQueue = (storageKey: string, rest: readonly unknown[]): void => {
  try {
    if (rest.length === 0) globalThis.localStorage.removeItem(storageKey);
    else globalThis.localStorage.setItem(storageKey, JSON.stringify(rest));
  } catch {
  }
};

const failureOf = (error: unknown): 'wait' | 'keep' | 'drop' => {
  const apiError = toApiError(error);

  if (apiError.kind === 'http' && apiError.status === 401) return 'keep';

  return isRejected(error) ? 'drop' : 'wait';
};

export const RETIRED_QUEUE_KEYS: readonly string[] = ['omf-mes.packing-work.outbox'];

export const forgetRetiredQueues = (): void => {
  for (const storageKey of RETIRED_QUEUE_KEYS) {
    try {
      globalThis.localStorage.removeItem(storageKey);
    } catch {
    }
  }
};

export const drainLegacyQueue = async <Entry>(
  client: Client,
  queue: LegacyQueue<Entry>,
): Promise<void> => {
  const stored = readQueue(queue.storageKey);
  const kept: unknown[] = [];

  for (const [index, value] of stored.entries()) {
    const entry = queue.parse(value);

    if (entry === null) continue;

    try {
      await queue.send(client, entry);
    } catch (error) {
      const failure = failureOf(error);

      if (failure === 'wait') {
        kept.push(...stored.slice(index));
        break;
      }

      if (failure === 'keep') {
        kept.push(value);
        continue;
      }

      console.warn(
        `[pop-legacy-outbox] ${queue.storageKey} 의 한 건을 서버가 거부해 내렸습니다`,
        error,
      );
    }
  }

  if (stored.length > 0) writeQueue(queue.storageKey, kept);
};

export const useLegacyOutboxDrain = (registered: boolean): void => {
  const { client } = useApiClient();
  const draining = useRef(false);

  useEffect(() => {
    forgetRetiredQueues();
  }, []);

  useEffect(() => {
    if (!registered) return;

    const drain = (): void => {
      if (draining.current) return;
      draining.current = true;
      void drainLegacyQueue(client, pqcQueue).finally(() => {
        draining.current = false;
      });
    };

    drain();
    globalThis.addEventListener('online', drain);

    return () => globalThis.removeEventListener('online', drain);
  }, [client, registered]);
};
