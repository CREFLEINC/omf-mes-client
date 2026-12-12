import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import { businessDateOf } from '../putaway/putaway';

export type InventoryCount = components['schemas']['InventoryCount'];
export type InventoryCountLine = components['schemas']['InventoryCountLine'];
export type InventoryCountLineUpsert = components['schemas']['InventoryCountLineUpsert'];
export type InventoryCountLineReplace = components['schemas']['InventoryCountLineReplace'];
export type InventoryCountSummary = components['schemas']['InventoryCountSummary'];

export const COUNT_LABEL = messages.physicalCount.record.counted;

export const hasUnsentEntry = (line: DraftLine): boolean =>
  line.inventoryCountLineId === null ||
  line.qty.trim() !== (line.previousQty === null ? '' : String(line.previousQty)) ||
  line.reasonCode !== (line.previousReasonCode ?? '');

export interface DraftLine {
  key: string;
  inventoryCountLineId: number | null;
  locationId: number;
  itemId: number;
  lotId: number | null;
  uomId: number;
  itemCode: string;
  lotNo: string | null;
  systemQty: number | null;
  counted: boolean;
  previousQty: number | null;
  previousCountedAt: string | null;
  previousReasonCode: string | null;
  qty: string;
  reasonCode: string;
}

export type QtyProblem = 'notNumber' | 'negative';

export const qtyProblemOf = (line: DraftLine): QtyProblem | null => {
  const trimmed = line.qty.trim();

  if (trimmed === '') {
    return null;
  }

  const value = Number(trimmed);

  if (!Number.isFinite(value)) {
    return 'notNumber';
  }

  return value < 0 ? 'negative' : null;
};

export const countedLines = (lines: DraftLine[]): DraftLine[] =>
  lines.filter((line) => line.qty.trim() !== '');

export const diffOf = (line: DraftLine): number | null => {
  if (line.systemQty === null || line.qty.trim() === '' || qtyProblemOf(line) !== null) {
    return null;
  }

  const counted = Number(line.qty.trim());

  return counted === line.systemQty ? null : counted - line.systemQty;
};

export const needsReason = (
  count: Pick<InventoryCount, 'blindCount'>,
  line: DraftLine,
): boolean => {
  if (line.qty.trim() === '' || qtyProblemOf(line) !== null) return false;
  const qty = Number(line.qty.trim());
  if (count.blindCount) return line.counted && line.previousQty !== qty;
  if (line.systemQty === null) return true;
  if (qty === line.systemQty) return false;

  return !line.counted || line.previousQty !== qty || line.reasonCode === '';
};

export const canSubmit = (
  location: { locationId: number } | null,
  lines: DraftLine[],
  hasWorker: boolean,
  queuedForLocation: number,
  count: Pick<InventoryCount, 'blindCount'>,
  activeReasonCodes: readonly string[],
): boolean => {
  if (location === null || !hasWorker || queuedForLocation > 0) {
    return false;
  }

  const counted = countedLines(lines);

  return (
    counted.length > 0 &&
    counted.every(
      (line) =>
        qtyProblemOf(line) === null &&
        (!needsReason(count, line) || activeReasonCodes.includes(line.reasonCode)),
    )
  );
};

export const linesPathOf = (inventoryCountId: number): string =>
  `/inventory/counts/${String(inventoryCountId)}/lines`;

export const queuedForLocationOf = (
  entries: { path?: string; body?: unknown }[],
  inventoryCountId: number,
  locationId: number,
): number =>
  entries.filter(
    (entry) =>
      entry.path === linesPathOf(inventoryCountId) &&
      (entry.body as { locationId?: number } | undefined)?.locationId === locationId,
  ).length;

export const toCountDraft = (
  count: InventoryCount,
  locationId: number,
  lines: DraftLine[],
  now: Date,
  workerNo: string,
  locationCode?: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: InventoryCountLineReplace = {
    locationId,
    businessDate: businessDateOf(now),
    occurredAt,
    lines: countedLines(lines).map((line): InventoryCountLineUpsert => ({
      ...(line.inventoryCountLineId === null
        ? {}
        : { inventoryCountLineId: line.inventoryCountLineId }),
      locationId: line.locationId,
      itemId: line.itemId,
      lotId: line.lotId,
      countedQty: Number(line.qty.trim()),
      uomId: line.uomId,
      countedAt:
        line.counted &&
        line.previousQty === Number(line.qty.trim()) &&
        line.reasonCode === (line.previousReasonCode ?? '') &&
        line.previousCountedAt !== null
          ? line.previousCountedAt
          : occurredAt,
      ...(line.reasonCode === '' ? {} : { varianceReasonCode: line.reasonCode }),
    })),
  };

  return {
    label: COUNT_LABEL,
    summary: joinSummary(count.inventoryCountNo, locationCode),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'PUT',
    path: linesPathOf(count.inventoryCountId),
    body,
    occurredAt,
    confirmation: 'pending',
  };
};
