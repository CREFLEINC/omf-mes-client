import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { locationNameOrCode } from '../../patterns/location-label';
import { isWarehouseWhole, type Location } from '../../patterns/locations';
import { createIdempotencyKey, type OutboxDraft } from '../../patterns/outbox';

export type PutawayTask = components['schemas']['PutawayTask'];
export type PutawayTaskComplete = components['schemas']['PutawayTaskComplete'];
export type { Location };

export const MATCHED = 'matched';
export const NOT_ALLOWED = 'notAllowed';
export const ANYWHERE = 'anywhere';

export type LocationVerdict = typeof MATCHED | typeof NOT_ALLOWED | typeof ANYWHERE;

export const verdictOf = (task: PutawayTask, location: Location): LocationVerdict => {
  if (task.allowedLocations.length === 0) {
    return ANYWHERE;
  }

  return task.allowedLocations.some((each) => each.locationId === location.locationId)
    ? MATCHED
    : NOT_ALLOWED;
};

export const scansLocation = (task: PutawayTask, locations: Location[] | undefined): boolean => {
  const [only, ...rest] = task.allowedLocations;
  if (only === undefined || rest.length > 0) {
    return true;
  }

  const found = locations?.find((each) => each.locationId === only.locationId);

  return found === undefined || !isWarehouseWhole(found);
};

export type AllowedNameOf = (location: PutawayTask['allowedLocations'][number]) => string;

export const allowedSummaryOf = (
  task: PutawayTask,
  nameOf: AllowedNameOf = locationNameOrCode,
): string | null => {
  const [first, ...rest] = task.allowedLocations;
  if (first === undefined) {
    return null;
  }

  return rest.length === 0
    ? nameOf(first)
    : messages.putaway.tasks.allowedMore(nameOf(first), String(rest.length));
};

export const lotMatches = (lotNo: string | null, scanned: string): boolean =>
  lotNo !== null && scanned.trim() === lotNo;

export interface CompleteInput {
  task: PutawayTask | null;
  location: Location | null;
  lotNo: string | null;
  scannedLot: string | null;
  hasWorker: boolean;
  confirmedOutside?: boolean;
}

export const canComplete = ({
  task,
  location,
  lotNo,
  scannedLot,
  hasWorker,
  confirmedOutside = false,
}: CompleteInput): boolean => {
  if (task === null || location === null || !hasWorker) {
    return false;
  }

  if (verdictOf(task, location) === NOT_ALLOWED && !confirmedOutside) {
    return false;
  }

  return scannedLot !== null && lotMatches(lotNo, scannedLot);
};

export const businessDateOf = (now: Date): string => {
  const pad = (value: number) => String(value).padStart(2, '0');

  return `${String(now.getFullYear())}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

export const toOutboxDraft = (
  task: PutawayTask,
  location: Location,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PutawayTaskComplete = {
    actualLocationId: location.locationId,
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.putaway.record,
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/putaway-tasks/${String(task.putawayTaskId)}:complete`,
    body,
    occurredAt,
    confirmation: 'pending',
  };
};

export const originOf = (task: PutawayTask): string => {
  const t = messages.putaway.tasks;
  const name = t.origin[task.originCode ?? 'GOODS_RECEIPT'];
  const no = task.originDocumentNo;
  if (no === null || no === undefined || no === '') return name;
  if (task.originCode === 'REPLENISHMENT_RECEIPT') return t.originWithNo(name, no);
  if (task.originCode === 'MATERIAL_RETURN') return t.originReturnWithNo(no);
  return name;
};

export const movedNoteOf = (task: PutawayTask, response: unknown, uom: string): string | null => {
  const moved = (response as { movedQty?: unknown } | undefined)?.movedQty;
  if (typeof moved !== 'number' || moved >= task.taskQty) return null;
  return moved <= 0
    ? messages.putaway.done.movedNone
    : messages.putaway.done.movedPartial(`${String(moved)} ${uom}`.trim());
};
