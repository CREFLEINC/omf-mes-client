import { isTransientStatus, type ApiError } from '@omf-mes/api-client';

import { ApiRequestError } from '../request';
import type { OutboxEntry } from './queue';

export type OutboxTransport = (entry: OutboxEntry) => Promise<unknown>;

export interface OutboxRejection {
  entry: OutboxEntry;
  error: ApiError;
  cascaded: boolean;
}

export interface FlushResult {
  sent: number;
  responses: Map<string, unknown>;
  rejected: OutboxRejection[];
  remaining: OutboxEntry[];
  outcome: 'drained' | 'unreachable';
}

const NO_LEADER: ApiError = { kind: 'http', status: 0 };

const readField = (response: unknown, field: string): string | null => {
  if (typeof response !== 'object' || response === null) {
    return null;
  }

  const value = (response as Record<string, unknown>)[field];

  return typeof value === 'string' || typeof value === 'number' ? String(value) : null;
};

const rejectedPartsOf = (entry: OutboxEntry, response: unknown): OutboxRejection[] => {
  const { parts, ...whole } = entry;
  if (parts === undefined) return [];

  const results = (response as { results?: PartResult[] } | null | undefined)?.results ?? [];

  return results.flatMap((result) => {
    const part = parts.find((each) => each.lotId === result.lotId);
    if (part === undefined || result.putAway) return [];

    return [
      {
        entry: {
          ...whole,
          id: `${entry.id}-${String(part.lotId)}`,
          idempotencyKey: part.key,
          summary: part.summary,
        },
        error: {
          kind: 'http' as const,
          status: 400,
          code: result.error?.code,
          message: result.error?.message,
        },
        cascaded: false,
      },
    ];
  });
};

interface PartResult {
  lotId: number;
  putAway: boolean;
  error?: { code: string; message: string };
}

export const flushQueue = async (
  entries: OutboxEntry[],
  send: OutboxTransport,
  keepAfterServerError: (entry: OutboxEntry) => boolean = () => true,
): Promise<FlushResult> => {
  const rejected: OutboxRejection[] = [];
  const brokenBatches = new Map<string, ApiError>();
  const responses = new Map<string, unknown>();
  const byKey = new Map<string, unknown>();
  const pending = [...entries];
  let sent = 0;

  for (let index = 0; index < pending.length; index += 1) {
    const entry = pending[index];

    if (entry === undefined) {
      continue;
    }

    const brokenBy = entry.batchId === undefined ? undefined : brokenBatches.get(entry.batchId);

    if (brokenBy !== undefined) {
      rejected.push({ entry, error: brokenBy, cascaded: true });
      continue;
    }

    let ready = entry;

    if (entry.pathFrom !== undefined) {
      const value = readField(responses.get(entry.pathFrom.entryId), entry.pathFrom.field);

      if (value === null) {
        rejected.push({ entry, error: NO_LEADER, cascaded: true });
        continue;
      }

      const { pathFrom, ...rest } = entry;
      ready = { ...rest, path: entry.path.replace(pathFrom.token, value) };
      pending[index] = ready;
    }

    try {
      const response = await send(ready);

      responses.set(entry.id, response);
      byKey.set(entry.idempotencyKey, response);
      sent += 1;
      rejected.push(...rejectedPartsOf(ready, response));
    } catch (cause) {
      const stop = (): FlushResult => ({
        sent,
        responses: byKey,
        rejected,
        remaining: pending.slice(index),
        outcome: 'unreachable',
      });

      if (!(cause instanceof ApiRequestError)) {
        return stop();
      }

      const error = cause.apiError;

      if (error.kind === 'network') {
        return stop();
      }

      if (error.kind === 'http' && isTransientStatus(error.status) && keepAfterServerError(entry)) {
        return stop();
      }

      rejected.push({ entry, error, cascaded: false });

      if (entry.batchId !== undefined) {
        brokenBatches.set(entry.batchId, error);
      }
    }
  }

  return { sent, responses: byKey, rejected, remaining: [], outcome: 'drained' };
};
