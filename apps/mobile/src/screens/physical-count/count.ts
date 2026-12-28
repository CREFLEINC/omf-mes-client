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
  line.reasonCode !== (line.previousReasonCode ?? '') ||
  (line.enteredAt !== null && line.qty.trim() !== '');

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
  recountBookQty: number | null;
  counted: boolean;
  previousQty: number | null;
  previousCountedAt: string | null;
  previousReasonCode: string | null;
  qty: string;
  reasonCode: string;
  enteredAt: string | null;
}

export interface LineEdit {
  qty: string;
  reasonCode: string;
  enteredAt: string | null;
  bookQtyAtEntry: number | null;
}

export type LineEdits = Readonly<Record<string, LineEdit>>;

type StockKey = Pick<DraftLine, 'itemId' | 'uomId'> & { lotId?: number | null };

export const isSameStock = (left: StockKey, right: StockKey): boolean =>
  left.itemId === right.itemId &&
  left.uomId === right.uomId &&
  (left.lotId ?? null) === (right.lotId ?? null);

export const recountBookQtyOf = (
  row: Pick<InventoryCountLine, 'systemQty' | 'currentQty' | 'adjustmentLockCode'>,
): number | null =>
  (row.adjustmentLockCode ? row.systemQty : (row.currentQty ?? row.systemQty)) ?? null;

const toDraftLine = (row: InventoryCountLine): DraftLine => ({
  key: `line-${String(row.inventoryCountLineId)}`,
  inventoryCountLineId: row.inventoryCountLineId,
  locationId: row.locationId,
  itemId: row.itemId,
  lotId: row.lotId ?? null,
  uomId: row.uomId,
  itemCode: row.itemCode ?? '',
  lotNo: row.lotNo ?? null,
  systemQty: row.systemQty ?? null,
  recountBookQty: recountBookQtyOf(row),
  counted: row.counted,
  previousQty: row.counted ? row.countedQty : null,
  previousCountedAt: row.counted ? row.countedAt : null,
  previousReasonCode: row.varianceReasonCode ?? null,
  qty: row.counted ? String(row.countedQty) : '',
  reasonCode: row.varianceReasonCode ?? '',
  enteredAt: null,
});

const applyEdit = (line: DraftLine, edit: LineEdit | undefined): DraftLine => {
  if (edit === undefined) return line;

  const { bookQtyAtEntry, ...entry } = edit;
  const typed = {
    ...line,
    ...entry,
    systemQty: entry.enteredAt === null ? line.systemQty : (bookQtyAtEntry ?? line.recountBookQty),
  };
  const matchesSystem = typed.qty.trim() !== '' && Number(typed.qty.trim()) === typed.systemQty;

  return matchesSystem ? { ...typed, reasonCode: '' } : typed;
};

export const mergeLines = (
  rows: readonly InventoryCountLine[],
  edits: LineEdits,
  added: readonly DraftLine[],
): DraftLine[] => [
  ...rows.map((row) => {
    const line = toDraftLine(row);
    const twin = added.find((each) => isSameStock(each, line));

    return applyEdit(line, edits[line.key] ?? (twin && edits[twin.key]));
  }),
  ...added
    .filter((line) => !rows.some((row) => isSameStock(row, line)))
    .map((line) => applyEdit(line, edits[line.key])),
];

export const uncountedPlanned = (lines: readonly DraftLine[]): number =>
  lines.filter((line) => line.inventoryCountLineId !== null && line.qty.trim() === '').length;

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
  if (count.blindCount || line.qty.trim() === '' || qtyProblemOf(line) !== null) return false;
  const qty = Number(line.qty.trim());
  if (line.systemQty === null) return true;
  if (qty === line.systemQty) return false;

  return !line.counted || line.previousQty !== qty || line.reasonCode === '';
};

export const showsReason = (count: Pick<InventoryCount, 'blindCount'>, line: DraftLine): boolean =>
  needsReason(count, line) || (!count.blindCount && line.reasonCode !== '');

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
      countedAt: line.enteredAt ?? line.previousCountedAt ?? occurredAt,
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
