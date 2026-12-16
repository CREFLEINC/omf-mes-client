import type { components } from '@omf-mes/api-client';

import { locationOptionLabel } from '../../patterns/location-label';

export type ShipmentRequestDetail = components['schemas']['ShipmentRequest'];
type RequestLine = components['schemas']['ShipmentRequestLine'];
type RequestLot = components['schemas']['ShipmentRequestLot'];
type Blocker = components['schemas']['ShipmentCompletionBlocker'];
type UnpickRecord = components['schemas']['ShipmentLotUnpickRecord'];

export interface UnpickRow {
  lineNo: number;
  itemId: number;
  lot: UnpickRecord;
}

export interface ReplacementRow {
  lineNo: number;
  itemId: number;
  lotNo: string;
  qty: number;
  replacedAt: string;
  workerName: string | null;
  workerNo: string | null;
  resultNo: string;
  resultRound: number;
  judgment: string | null;
  resultAt: string;
  nonconformanceNo: string | null;
  nextLotNo: string | null;
}

const nextPickedAfter = (lots: readonly RequestLot[], after: string): string | null => {
  const at = Date.parse(after);
  const later = lots
    .filter((lot) => Date.parse(lot.pickedAt) > at)
    .sort((a, b) => Date.parse(a.pickedAt) - Date.parse(b.pickedAt));
  return later[0]?.lotNo ?? null;
};

export const linesOf = (detail: ShipmentRequestDetail): RequestLine[] => detail.lines ?? [];

export const printableLots = (
  detail: ShipmentRequestDetail,
): { line: RequestLine; lot: RequestLot }[] =>
  linesOf(detail).flatMap((line) =>
    line.lots.filter((lot) => lot.statusCode !== 'REPLACED').map((lot) => ({ line, lot })),
  );

export const replacementsOf = (detail: ShipmentRequestDetail): ReplacementRow[] =>
  linesOf(detail)
    .flatMap((line) =>
      line.lots.flatMap((lot) =>
        lot.replacement === null
          ? []
          : [
              {
                lineNo: line.lineNo,
                itemId: line.itemId,
                lotNo: lot.lotNo,
                qty: lot.pickedQty,
                replacedAt: lot.replacement.replacedAt,
                workerName: lot.replacement.worker?.workerName ?? null,
                workerNo: lot.replacement.worker?.workerNo ?? null,
                resultNo: lot.replacement.resultNo,
                resultRound: lot.replacement.resultRound,
                judgment: lot.replacement.judgment,
                resultAt: lot.replacement.resultAt,
                nonconformanceNo: lot.replacement.nonconformanceNo,
                nextLotNo: nextPickedAfter(line.lots, lot.replacement.replacedAt),
              },
            ],
      ),
    )
    .sort((a, b) => a.replacedAt.localeCompare(b.replacedAt));

export const unpicksOf = (detail: ShipmentRequestDetail): UnpickRow[] =>
  linesOf(detail)
    .flatMap((line) =>
      (line.unpickedLots ?? []).map((lot) => ({ lineNo: line.lineNo, itemId: line.itemId, lot })),
    )
    .sort((a, b) => a.lot.unpickedAt.localeCompare(b.lot.unpickedAt));

export const blockerTarget = (blocker: Blocker): string =>
  blocker.lotNo ?? (blocker.lineNo === undefined ? '' : String(blocker.lineNo));

export const warehouseSummary = (
  detail: ShipmentRequestDetail,
): { warehouseName: string; lotCount: number; qty: number }[] => {
  const byName = new Map<string, { lots: Set<number>; qty: number }>();

  for (const { lot } of printableLots(detail)) {
    for (const portion of lot.portions) {
      const entry = byName.get(portion.warehouseName) ?? { lots: new Set<number>(), qty: 0 };
      entry.lots.add(lot.lotId);
      entry.qty += portion.qty;
      byName.set(portion.warehouseName, entry);
    }
  }

  return [...byName.entries()].map(([warehouseName, entry]) => ({
    warehouseName,
    lotCount: entry.lots.size,
    qty: entry.qty,
  }));
};

export const STAGING_ROLE = 'PUTAWAY_STAGING';

export const uomOfDetail = (detail: ShipmentRequestDetail): string => {
  const codes = [
    ...new Set(
      linesOf(detail)
        .map((line) => line.uomCode)
        .filter((code) => code !== ''),
    ),
  ];
  return codes.length === 1 ? (codes[0] ?? '') : '';
};

export const portionText = (portion: RequestLot['portions'][number], stagingLabel = ''): string => {
  const place =
    portion.locationCode === null
      ? `${portion.warehouseName} ${String(portion.qty)}`
      : `${portion.warehouseName} ${locationOptionLabel({ locationCode: portion.locationCode, aliasName: portion.locationAliasName })} ${String(portion.qty)}`;
  return portion.locationSystemRoleCode === STAGING_ROLE && stagingLabel !== ''
    ? `${place} (${stagingLabel})`
    : place;
};

export type SalesOrderRemaining =
  | { kind: 'none' }
  | { kind: 'cancelled' }
  | { kind: 'remaining'; remaining: number; ordered: number }
  | { kind: 'over'; over: number; ordered: number; shipped: number };

export const salesOrderRemainingOf = (line: RequestLine): SalesOrderRemaining => {
  const order = line.salesOrderLine;
  if (order === null) return { kind: 'none' };
  if (order.cancelled) return { kind: 'cancelled' };
  const remaining = order.orderedQty - order.shippedQty;
  return remaining < 0
    ? { kind: 'over', over: -remaining, ordered: order.orderedQty, shipped: order.shippedQty }
    : { kind: 'remaining', remaining, ordered: order.orderedQty };
};
