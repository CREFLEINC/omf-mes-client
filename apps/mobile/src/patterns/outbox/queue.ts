import { readLocal, writeLocal } from '../local-store';

export type OutboxMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export type OutboxConfirmation = 'immediate' | 'pending';

export interface OutboxFile {
  fileName: string;
  mimeType: string;
  data: string;
}

export interface OutboxPathFrom {
  entryId: string;
  field: string;
  token: string;
}

export interface OutboxEntry {
  id: string;
  label: string;
  summary?: string;
  idempotencyKey: string;
  method: OutboxMethod;
  path: string;
  body: unknown;
  occurredAt: string;
  confirmation: OutboxConfirmation;
  // A substituted LOT may return a new picking line ID.
  requiresLineResolution?: boolean;
  pickedItemId?: number;
  batchId?: string;
  workerNo?: string;
  warehouseId?: number;
  file?: OutboxFile;
  pathFrom?: OutboxPathFrom;
}

export interface OutboxDraft extends Omit<OutboxEntry, 'id'> {
  id?: string;
}

export const OUTBOX_KEY = 'outbox';

export const OUTBOX_BROKEN_KEY = 'outbox-broken';

const newId = (): string => {
  const buffer = new Uint8Array(8);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, '0')).join('');
};

export const readQueue = async (): Promise<OutboxEntry[]> => {
  const stored = await readLocal(OUTBOX_KEY);

  if (stored === null) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(stored);

    if (Array.isArray(parsed)) {
      return parsed as OutboxEntry[];
    }
  } catch {}

  await writeLocal(OUTBOX_BROKEN_KEY, stored);

  return [];
};

export const writeQueue = async (entries: OutboxEntry[]): Promise<void> => {
  await writeLocal(OUTBOX_KEY, JSON.stringify(entries));
};

export const appendEntry = (entries: OutboxEntry[], draft: OutboxDraft): OutboxEntry[] => {
  if (entries.some((entry) => entry.idempotencyKey === draft.idempotencyKey)) {
    return entries;
  }

  return [...entries, { ...draft, id: draft.id ?? newId() }];
};
