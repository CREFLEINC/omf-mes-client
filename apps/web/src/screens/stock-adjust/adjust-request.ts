import type { components } from '@omf-mes/api-client';

import type { AdjustHeaderDraft, AdjustLineDraft } from './types';
import { isExcludedLine, readQty } from './validation';

type InventoryAdjustmentCreate = components['schemas']['InventoryAdjustmentCreate'];
type InventoryAdjustmentLineUpsert = components['schemas']['InventoryAdjustmentLineUpsert'];

export const ADJUST_FORM_FIELDS: readonly string[] = ['reasonCode'];

const POSITIVE_INTEGER = /^\d+$/;

const readId = (raw: string): number | null => {
  const text = raw.trim();

  return POSITIVE_INTEGER.test(text) && Number(text) >= 1 ? Number(text) : null;
};

export interface AdjustRequestInput {
  inventoryCountId: number | null;
  header: AdjustHeaderDraft;
  lines: readonly AdjustLineDraft[];
}

const toLine = (line: AdjustLineDraft): InventoryAdjustmentLineUpsert | null => {
  const locationId = readId(line.locationId);
  const itemId = readId(line.itemId);
  const uomId = readId(line.uomId);
  const qty = readQty(line.adjustmentQtyText);

  if (locationId === null || itemId === null || uomId === null) return null;
  if (qty.kind !== 'qty') return null;

  const lotId = line.lotId.trim() === '' ? null : readId(line.lotId);

  if (line.lotId.trim() !== '' && lotId === null) return null;

  return {
    locationId,
    itemId,
    uomId,
    adjustmentQty: qty.value,
    ...(lotId === null ? {} : { lotId }),
    ...(line.countLineId === null ? {} : { inventoryCountLineId: line.countLineId }),
  };
};

export const toInventoryAdjustmentCreate = (
  input: AdjustRequestInput,
): InventoryAdjustmentCreate | null => {
  const reasonCode = input.header.reasonCode.trim();

  if (reasonCode === '') return null;

  const lines: InventoryAdjustmentLineUpsert[] = [];

  for (const line of input.lines) {
    if (isExcludedLine(line)) continue;

    const upsert = toLine(line);

    if (upsert === null) return null;

    lines.push(upsert);
  }

  if (lines.length === 0) return null;

  return {
    reasonCode,
    sendToErp: input.header.sendToErp,
    ...(input.inventoryCountId === null ? {} : { inventoryCountId: input.inventoryCountId }),
    lines,
  };
};

export interface AdjustLineSummary {
  includedCount: number;
  excludedCount: number;
}

export const summarizeAdjustLines = (lines: readonly AdjustLineDraft[]): AdjustLineSummary => {
  const excludedCount = lines.filter(isExcludedLine).length;

  return { includedCount: lines.length - excludedCount, excludedCount };
};
