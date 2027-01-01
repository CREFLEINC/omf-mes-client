import { messages } from '@omf-mes/i18n';
import type { components } from '@omf-mes/api-client';

import { createIdempotencyKey, joinSummary, type OutboxDraft } from '../../patterns/outbox';
import { tidy, type PackageUnit } from '../../patterns/package-qty';
import type { LotPlace } from '../../patterns/place-dialog';
import type { ItemRow } from './item-rows';
import {
  businessDateOf,
  isItemPickOf,
  type PickPlace,
  type PickTarget,
  type PickingItem,
  type PickingLine,
  type PickingOrder,
  type QueuedEntry,
  type QueuedPick,
} from './picking';

export type PickingItemPick = components['schemas']['PickingItemPick'];

export interface QueuedItemPick {
  itemId: number;
  lotNo: string;
  locationId: number | null;
  qty: number;
}

export const isItemLevel = (order: PickingOrder | null): boolean => order?.itemLevel === true;

const targetIdOf = (itemId: number): number => -itemId;

const pickedPlacesOf = (itemId: number, lines: readonly PickingLine[]): PickPlace[] =>
  lines
    .filter((line) => line.itemId === itemId)
    .flatMap((line) => line.pickedLots ?? [])
    .filter((lot) => lot.qty > 0)
    .map(({ locationId, locationCode, locationAliasName, qty }) => ({
      locationId,
      locationCode,
      locationAlias: locationAliasName,
      qty,
    }));

export const itemTargetsOf = (
  items: readonly PickingItem[],
  lines: readonly PickingLine[],
): PickTarget[] =>
  items
    .filter((item) => item.requestedQty > 0 || item.pickedQty > 0)
    .map((item) => ({
      pickingLineId: targetIdOf(item.itemId),
      itemId: item.itemId,
      itemCode: item.itemCode,
      itemName: item.itemName,
      plannedQty: item.requestedQty,
      cartLoadQty: item.cartLoadQty ?? null,
      pickedQty: item.pickedQty,
      lotId: null,
      locationId: null,
      uomId: null,
      uomCode: item.uomCode,
      noStockQty: item.noStockQty ?? 0,
      shortageQty: item.shortageQty ?? 0,
      places:
        item.pickedQty >= item.requestedQty ? pickedPlacesOf(item.itemId, lines) : item.locations,
    }));

export const placeNamesOf = (targets: readonly PickTarget[]): ReadonlyMap<number, string> =>
  new Map(
    targets.flatMap(({ places = [] }) =>
      places.flatMap((place) =>
        place.locationAlias ? [[place.locationId, place.locationAlias] as const] : [],
      ),
    ),
  );

export const itemPackagesOf = (items: readonly PickingItem[]): ReadonlyMap<number, PackageUnit> =>
  new Map(
    items.flatMap(({ itemId, packageQty, packageUomCode }) =>
      packageQty == null || packageQty <= 1 || packageUomCode == null
        ? []
        : [[itemId, { unitName: packageUomCode, qtyPerPackage: packageQty }] as const],
    ),
  );

const withoutSingles = (unit: PackageUnit | null): PackageUnit | null =>
  unit?.qtyPerPackage === 1 ? null : unit;

export const steadyUnitOf = (
  items: readonly PickingItem[],
  itemId: number,
  unitOfLots: PackageUnit | null,
): PackageUnit | null => {
  const item = items.find((each) => each.itemId === itemId);

  return item?.packageQty === undefined
    ? withoutSingles(unitOfLots)
    : (itemPackagesOf([item]).get(itemId) ?? null);
};

export const scannedUnitOf = (
  steady: PackageUnit | null,
  unitOfLot: PackageUnit | null,
): PackageUnit | null =>
  steady !== null && unitOfLot !== null && steady.qtyPerPackage === unitOfLot.qtyPerPackage
    ? steady
    : null;

export const queuedItemPicksOf = (
  entries: readonly QueuedEntry[],
  pickingOrderId: number,
): QueuedItemPick[] =>
  entries.flatMap((entry) => {
    if (!isItemPickOf(entry, pickingOrderId) || entry.pickedItemId === undefined) return [];
    const body = entry.body as PickingItemPick;

    return [
      {
        itemId: entry.pickedItemId,
        lotNo: body.lotNo,
        locationId: body.locationId ?? null,
        qty: body.qty ?? 0,
      },
    ];
  });

export const queuedTotalsOf = (
  targets: readonly PickTarget[],
  picks: readonly QueuedItemPick[],
): QueuedPick[] =>
  targets.flatMap((target) => {
    const waiting = picks
      .filter((pick) => pick.itemId === target.itemId)
      .reduce((sum, pick) => sum + pick.qty, 0);

    return waiting > 0
      ? [{ pickingLineId: target.pickingLineId, pickedQty: tidy(target.pickedQty + waiting) }]
      : [];
  });

export const placesLeftOf = (
  places: readonly LotPlace[],
  picks: readonly QueuedItemPick[],
  lotNo: string,
): LotPlace[] =>
  places
    .map((place) => ({
      ...place,
      qty: tidy(
        picks
          .filter((pick) => pick.lotNo === lotNo && pick.locationId === place.locationId)
          .reduce((left, pick) => left - pick.qty, place.qty),
      ),
    }))
    .filter((place) => place.qty > 0 || place.shortageQty > 0);

export const pickableRestOf = (rows: readonly ItemRow[]): { row: ItemRow; qty: number }[] =>
  rows
    .map((row) => ({ row, qty: tidy(row.remaining - row.noStock) }))
    .filter((rest) => rest.qty > 0);

export const toItemPickDraft = (
  order: PickingOrder,
  target: PickTarget,
  lotNo: string,
  locationId: number | null,
  qty: string,
  batchId: string,
  now: Date,
  workerNo: string,
): OutboxDraft => {
  const occurredAt = now.toISOString();
  const body: PickingItemPick = {
    lotNo,
    qty: Number(qty.trim()),
    ...(locationId === null ? {} : { locationId }),
    businessDate: businessDateOf(now),
    occurredAt,
  };

  return {
    label: messages.materialPicking.record.picked,
    summary: joinSummary(lotNo, qty),
    workerNo,
    idempotencyKey: createIdempotencyKey(),
    method: 'POST',
    path: `/logistics/picking-orders/${String(order.pickingOrderId)}:pick-item`,
    body,
    pickedItemId: target.itemId,
    batchId,
    occurredAt,
    confirmation: 'pending',
  };
};
