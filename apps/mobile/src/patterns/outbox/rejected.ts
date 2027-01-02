import type { ApiError } from '@omf-mes/api-client';

import { readLocal, writeLocal } from '../local-store';
import type { OutboxEntry } from './queue';
import { entryInActiveLanguage } from './recorded-language';
import type { OutboxRejection } from './send';

export interface RejectedRecord {
  entry: OutboxEntry;
  error: ApiError;
  cascaded: boolean;
  rejectedAt: string;
}

export const brokenBatchesOf = (rejections: OutboxRejection[]): Map<string, ApiError> => {
  const broken = new Map<string, ApiError>();

  for (const rejection of rejections) {
    const batchId = rejection.entry.batchId;

    if (batchId !== undefined && !broken.has(batchId)) {
      broken.set(batchId, rejection.error);
    }
  }

  return broken;
};

export const OUTBOX_REJECTED_KEY = 'outbox-rejected';

export const OUTBOX_REJECTED_BROKEN_KEY = 'outbox-rejected-broken';

export const REJECTED_LIMIT = 100;

export const readRejected = async (): Promise<RejectedRecord[]> => {
  const stored = await readLocal(OUTBOX_REJECTED_KEY);

  if (stored === null) {
    return [];
  }

  try {
    const parsed: unknown = JSON.parse(stored);

    if (Array.isArray(parsed)) {
      return (parsed as RejectedRecord[]).map((record) => ({
        ...record,
        entry: entryInActiveLanguage(record.entry),
      }));
    }
  } catch {}

  await writeLocal(OUTBOX_REJECTED_BROKEN_KEY, stored);

  return [];
};

export const writeRejected = async (records: RejectedRecord[]): Promise<void> => {
  await writeLocal(OUTBOX_REJECTED_KEY, JSON.stringify(records));
};

const withoutFileBody = (entry: OutboxEntry): OutboxEntry =>
  entry.file === undefined ? entry : { ...entry, file: { ...entry.file, data: '' } };

export const appendRejected = (
  records: RejectedRecord[],
  rejections: OutboxRejection[],
  rejectedAt: string,
): RejectedRecord[] => {
  const added = rejections.map((rejection) => ({
    entry: withoutFileBody(rejection.entry),
    error: rejection.error,
    cascaded: rejection.cascaded,
    rejectedAt,
  }));

  return [...records, ...added].slice(-REJECTED_LIMIT);
};

export const dropRejected = (records: RejectedRecord[], ids: readonly string[]): RejectedRecord[] =>
  records.filter((record) => !ids.includes(record.entry.id));
