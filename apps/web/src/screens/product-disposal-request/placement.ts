import { messages } from '@omf-mes/i18n';

import type { PlacementQuery } from './queries';
import type { DisposalTarget } from './types';

const t = messages.productDisposalRequest.placement;

export interface PlacementEntry {
  lotId: number | null;
  warehouseId: number | null;
  locationId: number | null;
  onHandQty: number;
  /** 이 자리로 옮기는 중인 수량 — 아직 보유는 아니지만 재고가 없는 것도 아니다. */
  inTransitQty: number;
}

const groupByLocation = (
  rows: readonly (PlacementEntry & { warehouseId: number; locationId: number })[],
): Placement[] => {
  const byLocation = new Map<string, Placement>();

  for (const row of rows) {
    const key = `${String(row.warehouseId)}:${String(row.locationId)}`;
    const seen = byLocation.get(key);

    if (seen === undefined) {
      byLocation.set(key, {
        lotId: row.lotId ?? 0,
        warehouseId: row.warehouseId,
        locationId: row.locationId,
        onHandQty: row.onHandQty,
      });
      continue;
    }

    seen.onHandQty += row.onHandQty;
  }

  return [...byLocation.values()];
};

export interface Placement {
  lotId: number;
  warehouseId: number;
  locationId: number;
  onHandQty: number;
}

export type PlacementResult =
  | { kind: 'resolved'; warehouseId: number; placements: readonly Placement[] }
  | { kind: 'blocked'; reason: string; isRetryable?: boolean };

export const resolvePlacements = (
  targets: readonly DisposalTarget[],
  entriesOf: (lotId: number) => PlacementQuery,
): PlacementResult => {
  if (targets.length === 0) return { kind: 'blocked', reason: t.noTarget };

  const placements: Placement[] = [];

  for (const target of targets) {
    if (target.lotId === null) return { kind: 'blocked', reason: t.lotMissing };

    const query = entriesOf(target.lotId);

    if (query.kind === 'pending') return { kind: 'blocked', reason: t.pending };
    if (query.kind === 'failed') return { kind: 'blocked', reason: t.failed, isRetryable: true };

    const entries = query.entries;

    const rows = entries.filter(
      (entry): entry is PlacementEntry & { warehouseId: number; locationId: number } =>
        entry.warehouseId !== null && entry.locationId !== null,
    );

    const seats = groupByLocation(rows);
    const [seat] = seats;

    if (seat === undefined) return { kind: 'blocked', reason: t.notFound };
    if (seats.length > 1) return { kind: 'blocked', reason: t.split };

    if (target.decisionQty > seat.onHandQty) {
      return { kind: 'blocked', reason: t.overOnHand(target.lotNo ?? String(target.lotId)) };
    }

    placements.push({ ...seat, lotId: target.lotId });
  }

  const [first] = placements;
  if (first === undefined) return { kind: 'blocked', reason: t.noTarget };

  if (placements.some((placement) => placement.warehouseId !== first.warehouseId)) {
    return { kind: 'blocked', reason: t.mixedWarehouse };
  }

  return { kind: 'resolved', warehouseId: first.warehouseId, placements };
};
