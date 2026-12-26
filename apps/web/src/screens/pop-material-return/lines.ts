import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatBaseQty, isCountUom, parseQtyInput } from '../../patterns/package-qty';
import { applyKeypadKey, type PuKey } from '../../patterns/pop-uniform';
import { plantToday } from '../../patterns/plant-time';

export type MaterialReturnLotLookup = components['schemas']['MaterialReturnLotLookup'];
export type MaterialReturnReceive = components['schemas']['MaterialReturnReceive'];

export interface ReturnLine {
  lotId: number;
  lotNo: string;
  itemCode: string;
  itemName: string;
  itemSpec?: string | null;
  uomCode: string;
  returnableQty: number;
  suggestedQty: number | null;
  issueWarehouse: { warehouseId: number; warehouseName: string };
  pickedWorkOrderId: number | null;
  qtyText: string;
}

export const defaultQtyTextOf = (suggestedQty: number | null, returnableQty: number): string =>
  suggestedQty !== null && suggestedQty > 0 && suggestedQty <= returnableQty
    ? String(suggestedQty)
    : '';

export const typeQtyKey = (
  value: string,
  key: PuKey,
  { decimal, fresh }: { decimal: boolean; fresh: boolean },
): string => applyKeypadKey(fresh && key !== 'back' ? '' : value, key, { decimal });

export const lineOf = (
  lookup: MaterialReturnLotLookup,
  pickedWorkOrderId: number | null = null,
  qtyText = defaultQtyTextOf(
    (lookup.suggestedQty as number | undefined) ?? null,
    lookup.returnableQty,
  ),
): ReturnLine => ({
  lotId: lookup.lotId,
  lotNo: lookup.lotNo,
  itemCode: lookup.item.itemCode,
  itemName: lookup.item.itemName,
  itemSpec: lookup.item.itemSpec,
  uomCode: lookup.uom.uomCode,
  returnableQty: lookup.returnableQty,
  suggestedQty: (lookup.suggestedQty as number | undefined) ?? null,
  issueWarehouse: {
    warehouseId: lookup.issueWarehouse.warehouseId,
    warehouseName: lookup.issueWarehouse.warehouseName,
  },
  pickedWorkOrderId,
  qtyText,
});

export const qtyHintOf = (
  suggestedQty: number | null,
  returnableQty: number,
  uomCode: string,
): string => {
  const t = messages.materialReturn.pop;
  const returnable = t.returnableHint(formatBaseQty(returnableQty, uomCode));

  return suggestedQty === null
    ? returnable
    : `${t.leftHint(formatBaseQty(suggestedQty, uomCode))}, ${returnable}`;
};

export const addLine = (
  lines: readonly ReturnLine[],
  line: ReturnLine,
): { lines: ReturnLine[]; selected: number } => {
  const index = lines.findIndex((each) => each.lotId === line.lotId);

  if (index < 0) return { lines: [...lines, line], selected: lines.length };

  const current = lines[index] as ReturnLine;
  const merged: ReturnLine =
    line.pickedWorkOrderId === null
      ? { ...current, returnableQty: line.returnableQty, suggestedQty: line.suggestedQty }
      : {
          ...current,
          returnableQty: line.returnableQty,
          suggestedQty: line.suggestedQty,
          pickedWorkOrderId: line.pickedWorkOrderId,
          qtyText: line.qtyText === '' ? current.qtyText : line.qtyText,
        };

  return { lines: lines.map((each, at) => (at === index ? merged : each)), selected: index };
};

export const removeLine = (
  lines: readonly ReturnLine[],
  index: number,
  selected: number | null,
): { lines: ReturnLine[]; selected: number | null } => {
  const next = lines.filter((_, at) => at !== index);

  if (next.length === 0) return { lines: next, selected: null };
  if (selected === null) return { lines: next, selected: null };
  if (selected === index) return { lines: next, selected: Math.min(index, next.length - 1) };

  return { lines: next, selected: selected > index ? selected - 1 : selected };
};

export type QtyProblem = 'range' | 'integer';

export const qtyProblemOf = (line: ReturnLine): QtyProblem | null => {
  const qty = parseQtyInput(line.qtyText);
  if (qty === null) return null;
  if (isCountUom(line.uomCode) && !Number.isInteger(qty)) return 'integer';
  if (!(qty > 0) || qty > line.returnableQty) return 'range';

  return null;
};

export const isReady = (line: ReturnLine): boolean =>
  parseQtyInput(line.qtyText) !== null && qtyProblemOf(line) === null;

export const canSubmit = (lines: readonly ReturnLine[]): boolean =>
  lines.length > 0 && lines.every(isReady);

export type ReturnBlock = 'empty' | 'missingQty' | 'badQty' | 'ready';

export const blockedReasonOf = (lines: readonly ReturnLine[]): ReturnBlock => {
  if (lines.length === 0) return 'empty';
  if (lines.some((line) => qtyProblemOf(line) !== null)) return 'badQty';

  return lines.every(isReady) ? 'ready' : 'missingQty';
};

const roundQty = (qty: number): number => Math.round(qty * 1_000_000) / 1_000_000;

export const totalsOf = (lines: readonly ReturnLine[]): string => {
  const sums = new Map<string, number>();

  for (const line of lines) {
    const qty = parseQtyInput(line.qtyText);
    if (qty === null) continue;
    sums.set(line.uomCode, roundQty((sums.get(line.uomCode) ?? 0) + qty));
  }

  return [...sums.entries()].map(([uom, qty]) => formatBaseQty(qty, uom)).join(', ');
};

export const toReceiveBody = (
  lines: readonly ReturnLine[],
  now: Date = new Date(),
): MaterialReturnReceive => ({
  businessDate: plantToday(now),
  occurredAt: now.toISOString(),
  lines: lines.map((line) => ({
    lotId: line.lotId,
    returnQty: parseQtyInput(line.qtyText) ?? 0,
    ...(line.pickedWorkOrderId === null ? {} : { workOrderId: line.pickedWorkOrderId }),
  })),
});

export type Destination =
  | { kind: 'staging' }
  | { kind: 'other'; warehouseName: string }
  | { kind: 'stagingOf'; warehouseName: string };

export const destinationOf = (
  line: Pick<ReturnLine, 'issueWarehouse'>,
  terminalWarehouseId: number | null,
): Destination => {
  if (terminalWarehouseId === null) {
    return { kind: 'stagingOf', warehouseName: line.issueWarehouse.warehouseName };
  }

  return line.issueWarehouse.warehouseId === terminalWarehouseId
    ? { kind: 'staging' }
    : { kind: 'other', warehouseName: line.issueWarehouse.warehouseName };
};

export const lineIndexOfField = (field: string | undefined): number | null => {
  if (field === undefined) return null;
  const matched = /^lines\[(\d+)\]/u.exec(field);

  return matched === null ? null : Number(matched[1]);
};
