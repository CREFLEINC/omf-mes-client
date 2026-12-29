import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

import { formatBaseQty, isCountUom, parseQtyInput } from '../../patterns/package-qty';
import { applyKeypadKey, type PuKey } from '../../patterns/pop-uniform';
import { plantToday } from '../../patterns/plant-time';
import type { ReturnLabelLot } from './return-label-print';

export type MaterialReturnLotLookup = components['schemas']['MaterialReturnLotLookup'];
export type MaterialReturnReceive = components['schemas']['MaterialReturnReceive'];

export interface ReturnLine {
  lotId: number;
  lotNo: string;
  itemId: number;
  itemCode: string;
  itemName: string;
  itemSpec?: string | null;
  uomCode: string;
  returnableQty: number;
  suggestedQty: number | null;
  /** 생산 POP 반납 기록 중 아직 입고 안 된 양(#2772) — 없으면(0) null. 수량 칸 기본값이고, 받은 양이 다르면 라벨을 다시 낸다. */
  fieldReturnQty: number | null;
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

export const pendingQtyOf = (qty: number | null | undefined): number | null =>
  qty === null || qty === undefined || qty <= 0 ? null : qty;

/** 수량 칸 기본값 — 생산 POP 반납 수량이 있으면 그 값, 없으면 남은 양(사용자 결정 2026-12-25 · #2772). */
export const lineDefaultQtyText = (
  fieldReturnQty: number | null,
  suggestedQty: number | null,
  returnableQty: number,
): string => defaultQtyTextOf(fieldReturnQty ?? suggestedQty, returnableQty);

export const lineOf = (
  lookup: MaterialReturnLotLookup,
  pickedWorkOrderId: number | null = null,
  qtyText = lineDefaultQtyText(
    pendingQtyOf(lookup.fieldReturnPendingQty),
    (lookup.suggestedQty as number | undefined) ?? null,
    lookup.returnableQty,
  ),
): ReturnLine => ({
  lotId: lookup.lotId,
  lotNo: lookup.lotNo,
  itemId: lookup.item.itemId,
  itemCode: lookup.item.itemCode,
  itemName: lookup.item.itemName,
  itemSpec: lookup.item.itemSpec,
  uomCode: lookup.uom.uomCode,
  returnableQty: lookup.returnableQty,
  suggestedQty: (lookup.suggestedQty as number | undefined) ?? null,
  fieldReturnQty: pendingQtyOf(lookup.fieldReturnPendingQty),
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
  fieldReturnQty: number | null = null,
): string => {
  const t = messages.materialReturn.pop;
  const returnable = t.returnableHint(formatBaseQty(returnableQty, uomCode));

  if (fieldReturnQty !== null)
    return `${t.fieldReturnHint(formatBaseQty(fieldReturnQty, uomCode))}, ${returnable}`;
  return suggestedQty === null
    ? returnable
    : `${t.leftHint(formatBaseQty(suggestedQty, uomCode))}, ${returnable}`;
};

/** 수량 비교 — 응답 줄을 더한 소수 오차(0.1 + 0.2)를 6자리에서 버린다. */
const sameQty = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;

/** 받은 수량이 생산 POP 반납 수량(라벨 수량)과 다른 LOT — 받은 수량으로 라벨을 다시 낸다(#2772). */
export const relabelLotsOf = (
  sent: readonly ReturnLine[],
  received: readonly { lotId: number; qty: number }[],
): ReturnLabelLot[] =>
  sent.flatMap((line) => {
    const got = received.find((each) => each.lotId === line.lotId)?.qty;
    return line.fieldReturnQty === null || got === undefined || sameQty(got, line.fieldReturnQty)
      ? []
      : [
          {
            lotId: line.lotId,
            lotNo: line.lotNo,
            itemCode: line.itemCode,
            itemName: line.itemName,
            qty: got,
          },
        ];
  });

export const addLine = (
  lines: readonly ReturnLine[],
  line: ReturnLine,
): { lines: ReturnLine[]; selected: number } => {
  const index = lines.findIndex((each) => each.lotId === line.lotId);

  if (index < 0) return { lines: [...lines, line], selected: lines.length };

  const current = lines[index] as ReturnLine;
  const merged: ReturnLine =
    line.pickedWorkOrderId === null
      ? {
          ...current,
          returnableQty: line.returnableQty,
          suggestedQty: line.suggestedQty,
          // W/O 로 담은 줄은 그 W/O 몫이 라벨 수량이다 — LOT 만 다시 스캔한 합계로 덮지 않는다(#2772).
          fieldReturnQty:
            current.pickedWorkOrderId === null ? line.fieldReturnQty : current.fieldReturnQty,
        }
      : {
          ...current,
          returnableQty: line.returnableQty,
          suggestedQty: line.suggestedQty,
          pickedWorkOrderId: line.pickedWorkOrderId,
          fieldReturnQty: line.fieldReturnQty,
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
