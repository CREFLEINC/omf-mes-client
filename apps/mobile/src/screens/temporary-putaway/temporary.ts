import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { isStockableLocation, type Location } from '../../patterns/locations';
import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';
import type { PendingLot, PendingLotLookup } from '../putaway/direct';
import { businessDateOf, type PutawayTask } from '../putaway/putaway';

export type PutawayTaskCompleteTemporary = components['schemas']['PutawayTaskCompleteTemporary'];
export type PutawayTemporary = components['schemas']['PutawayTemporary'];
export type TemporaryWarehouse = NonNullable<PendingLotLookup['temporaryWarehouses']>[number];

export const PUTAWAY_TASK_TEMPORARY_REASON = 'PUTAWAY_TASK_TEMPORARY_REASON';

export const temporaryLocationsOf = (locations: Location[]): Location[] =>
  locations.filter(isStockableLocation);

export const isAlreadyPutAway = (task: PutawayTask): boolean =>
  task.actualLocationId !== null && task.actualLocationId !== undefined;

export const temporaryPathOf = (putawayTaskId: number): string =>
  `/logistics/putaway-tasks/${String(putawayTaskId)}:complete-temporary`;

export interface QueuedTemporary {
  path: string;
}

export const queuedCountOf = (entries: QueuedTemporary[], putawayTaskId: number): number =>
  entries.filter((entry) => entry.path === temporaryPathOf(putawayTaskId)).length;

export interface TemporaryDraft {
  location: Location | null;
  reasonCode: string;
  remarks: string;
}

export const canSubmit = (
  task: PutawayTask | null,
  draft: TemporaryDraft,
  hasWorker: boolean,
  queuedCount: number,
): boolean => {
  if (task === null || draft.location === null || !hasWorker) {
    return false;
  }

  if (isAlreadyPutAway(task) || queuedCount > 0) {
    return false;
  }

  return draft.reasonCode !== '' || draft.remarks.trim() !== '';
};

export const toOutboxDraft = (
  task: PutawayTask,
  draft: TemporaryDraft,
  location: Location,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PutawayTaskCompleteTemporary = {
    actualLocationId: location.locationId,
    reasonCode: draft.reasonCode === '' ? null : draft.reasonCode,
    remarks: draft.remarks.trim() === '' ? null : draft.remarks.trim(),
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.temporaryPutaway.record,
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: temporaryPathOf(task.putawayTaskId),
    body,
    occurredAt,
    confirmation: 'pending',
  };
};

export const initialWarehouseOf = (
  lot: Pick<PendingLot, 'lotStatusCode'>,
  warehouses: readonly TemporaryWarehouse[],
): number | null => {
  const [only, ...rest] = warehouses;

  return lot.lotStatusCode === 'DEFECTIVE' && only !== undefined && rest.length === 0
    ? only.warehouseId
    : null;
};

export const toTemporaryLotDraft = (
  lot: Pick<PendingLot, 'lotId' | 'lotNo'>,
  warehouse: Pick<TemporaryWarehouse, 'warehouseId' | 'warehouseName'>,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PutawayTemporary = {
    warehouseId: warehouse.warehouseId,
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.temporaryPutaway.record,
    summary: `${lot.lotNo} → ${warehouse.warehouseName}`,
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/putaway-pending-lots/${String(lot.lotId)}:putaway-temporary`,
    body,
    occurredAt,
    confirmation: 'pending',
  };
};
