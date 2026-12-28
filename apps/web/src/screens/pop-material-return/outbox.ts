import {
  WAREHOUSE_HEADER,
  warehouseHeaderOf,
  type ApiClient,
  type ApiError,
  type components,
} from '@omf-mes/api-client';

import { isRejected } from '../../patterns/outbox-policy';
import { runRequest, toApiError } from '../../patterns/request';
import type { MaterialReturnReceive } from './lines';

type Client = ApiClient['client'];
export type MaterialReturn = components['schemas']['MaterialReturn'];

export interface MaterialReturnOutboxEntry {
  idempotencyKey: string;
  workerNo: string;
  warehouseId?: number;
  body: MaterialReturnReceive;
}

const STORAGE_KEY = 'omf-mes.pop-material-return.outbox';

export interface DrainResult {
  accepted: number;
  rejected: number;
  lastRejection: ApiError | null;
}

let drainInFlight: Promise<DrainResult> | null = null;

const isEntry = (value: unknown): value is MaterialReturnOutboxEntry => {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  const body = entry.body;
  if (typeof body !== 'object' || body === null) return false;
  const fields = body as Record<string, unknown>;

  return (
    typeof entry.idempotencyKey === 'string' &&
    entry.idempotencyKey !== '' &&
    typeof entry.workerNo === 'string' &&
    entry.workerNo !== '' &&
    typeof fields.businessDate === 'string' &&
    typeof fields.occurredAt === 'string' &&
    Array.isArray(fields.lines) &&
    fields.lines.length > 0
  );
};

const readEntries = (): MaterialReturnOutboxEntry[] => {
  try {
    const parsed: unknown = JSON.parse(globalThis.localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
};

const writeEntries = (entries: readonly MaterialReturnOutboxEntry[]): void => {
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
  } catch {
    throw new Error('반납 입고를 단말에 저장하지 못했습니다.');
  }
};

const removeEntry = (idempotencyKey: string): void => {
  writeEntries(readEntries().filter((entry) => entry.idempotencyKey !== idempotencyKey));
};

export const enqueueMaterialReturn = (entry: MaterialReturnOutboxEntry): void => {
  const rest = readEntries().filter((each) => each.idempotencyKey !== entry.idempotencyKey);
  writeEntries([...rest, entry]);
};

export const pendingMaterialReturnCount = (): number => readEntries().length;

export const postMaterialReturn = (
  client: Client,
  entry: MaterialReturnOutboxEntry,
): Promise<MaterialReturn> =>
  runRequest(() =>
    client.POST('/production/material-returns', {
      params: {
        header: { 'Idempotency-Key': entry.idempotencyKey, 'X-Worker-No': entry.workerNo },
      },
      headers: { [WAREHOUSE_HEADER]: warehouseHeaderOf(entry.warehouseId) },
      body: entry.body,
    }),
  );

export const drainMaterialReturns = (client: Client): Promise<DrainResult> => {
  if (drainInFlight !== null) return drainInFlight;
  drainInFlight = (async () => {
    const entries = readEntries();
    let accepted = 0;
    let rejected = 0;
    let lastRejection: ApiError | null = null;
    for (const entry of entries) {
      try {
        await postMaterialReturn(client, entry);
        accepted += 1;
      } catch (error) {
        if (!isRejected(error)) throw error;
        rejected += 1;
        lastRejection = toApiError(error);
      }
      removeEntry(entry.idempotencyKey);
    }
    return { accepted, rejected, lastRejection };
  })().finally(() => {
    drainInFlight = null;
  });
  return drainInFlight;
};
