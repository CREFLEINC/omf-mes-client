import { localKeys, readLocal, removeLocal, writeLocal } from '../local-store';
import { entryInActiveLanguage } from './recorded-language';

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

export interface OutboxPart {
  lotId: number;
  key: string;
  summary: string;
}

export interface OutboxEntry {
  id: string;
  label: string;
  summary?: string;
  itemCode?: string;
  qtyText?: string;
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
  parts?: OutboxPart[];
}

export interface OutboxDraft extends Omit<OutboxEntry, 'id'> {
  id?: string;
}

export const OUTBOX_KEY = 'outbox';

export const OUTBOX_BROKEN_KEY = 'outbox-broken';

export const OUTBOX_FILE_PREFIX = 'outbox-file:';

interface StoredEntry extends Omit<OutboxEntry, 'file'> {
  file?: OutboxFile & { bodyKey?: string };
}

const heldBodies = new Map<string, string>();

const bodyKeyOf = (entry: OutboxEntry): string | null =>
  entry.file === undefined || entry.file.data === '' ? null : `${OUTBOX_FILE_PREFIX}${entry.id}`;

const readBody = async (key: string): Promise<string> => {
  const held = heldBodies.get(key);
  if (held !== undefined) return held;

  const stored = await readLocal(key);
  if (stored === null) return '';

  heldBodies.set(key, stored);
  return stored;
};

const withBody = async (entry: StoredEntry): Promise<OutboxEntry> => {
  if (entry.file?.bodyKey === undefined) return entry;

  const { bodyKey, ...file } = entry.file;
  return { ...entry, file: { ...file, data: await readBody(bodyKey) } };
};

const withoutBody = (entry: OutboxEntry): StoredEntry => {
  const bodyKey = bodyKeyOf(entry);
  if (entry.file === undefined || bodyKey === null) return entry;

  return { ...entry, file: { ...entry.file, data: '', bodyKey } };
};

const dropBody = async (key: string): Promise<void> => {
  await removeLocal(key);
  heldBodies.delete(key);
};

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

  let entries: StoredEntry[] | null = null;

  try {
    const parsed: unknown = JSON.parse(stored);

    if (Array.isArray(parsed)) {
      entries = (parsed as StoredEntry[]).map(entryInActiveLanguage);
    }
  } catch {}

  if (entries !== null) {
    return Promise.all(entries.map(withBody));
  }

  await writeLocal(OUTBOX_BROKEN_KEY, stored);

  return [];
};

export const writeQueue = async (entries: OutboxEntry[]): Promise<void> => {
  const used = new Set<string>();

  for (const entry of entries) {
    const key = bodyKeyOf(entry);
    const data = entry.file?.data;
    if (key === null || data === undefined) continue;

    used.add(key);
    if (heldBodies.get(key) === data) continue;

    await writeLocal(key, data);
    heldBodies.set(key, data);
  }

  await writeLocal(OUTBOX_KEY, JSON.stringify(entries.map(withoutBody)));

  await Promise.allSettled([...heldBodies.keys()].filter((key) => !used.has(key)).map(dropBody));
};

export const dropUnusedBodies = async (entries: OutboxEntry[]): Promise<void> => {
  if ((await readLocal(OUTBOX_BROKEN_KEY)) !== null) return;

  const used = new Set(entries.map(bodyKeyOf));
  const keys = await localKeys();

  await Promise.allSettled(
    keys.filter((key) => key.startsWith(OUTBOX_FILE_PREFIX) && !used.has(key)).map(dropBody),
  );
};

export const appendEntry = (entries: OutboxEntry[], draft: OutboxDraft): OutboxEntry[] => {
  if (entries.some((entry) => entry.idempotencyKey === draft.idempotencyKey)) {
    return entries;
  }

  return [...entries, { ...draft, id: draft.id ?? newId() }];
};
