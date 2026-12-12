import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import type { Location } from '../../patterns/locations';
import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';
import { businessDateOf } from '../putaway/putaway';

export type RecycleEntryCreate = components['schemas']['RecycleEntryCreate'];
export type RecycleEntry = components['schemas']['RecycleEntry'];

export interface ItemRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  baseUomId?: number;
}

export const RECYCLE_PATH = '/logistics/recycle-entries';

export const itemOfCode = (rows: ItemRow[], code: string): ItemRow | null => {
  const wanted = code.trim().toLocaleUpperCase('en-US');

  return rows.find((row) => row.itemCode.toLocaleUpperCase('en-US') === wanted) ?? null;
};

export type QtyProblem = 'empty' | 'notNumber' | 'notPositive';

export const qtyProblem = (text: string): QtyProblem | null => {
  const trimmed = text.trim();

  if (trimmed === '') {
    return 'empty';
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  return value <= 0 ? 'notPositive' : null;
};

export interface RecycleDraft {
  itemCode: string;
  warehouseId: number | null;
  location: Location | null;
  quantity: string;
  remarks: string;
}

export const canSubmit = (
  draft: RecycleDraft,
  item: ItemRow | null,
  hasWorker: boolean,
): boolean => {
  if (!hasWorker || item === null) {
    return false;
  }

  if (draft.warehouseId === null || draft.location === null) {
    return false;
  }

  return qtyProblem(draft.quantity) === null;
};

export const toOutboxDraft = (
  draft: RecycleDraft,
  itemId: number,
  warehouseId: number,
  locationId: number,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: RecycleEntryCreate = {
    itemId,
    quantity: Number(draft.quantity.trim()),
    warehouseId,
    locationId,
    businessDate: businessDateOf(now),
    occurredAt,
    ...(draft.remarks.trim() === '' ? {} : { remarks: draft.remarks.trim() }),
  };

  return {
    label: messages.recycleEntry.record,
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: RECYCLE_PATH,
    body,
    occurredAt,
    confirmation: 'pending',
  };
};
