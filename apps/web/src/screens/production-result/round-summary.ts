import type { components } from '@omf-mes/api-client';

type Lot = components['schemas']['Lot'];
type ProductionResult = components['schemas']['ProductionResult'];

export type RoundState = 'done' | 'current' | 'waiting' | 'voided';

export interface RoundRow {
  lotId: number;
  lotNo: string;
  round: number;
  plannedQty: number;
  carriedQty: number;
  goodQty: number | null;
  defectQty: number | null;
  enteredAt: string | null;
  state: RoundState;
}

export interface RoundSummary {
  rows: RoundRow[];
  unassignedDefectQty: number | null;
  doneCount: number;
}

const stateOf = (lot: Lot, currentLotId: number | null): RoundState => {
  if (lot.lifecycleStatusCode === 'VOIDED') return 'voided';
  if ((lot.completedAt ?? null) !== null) return 'done';
  if (lot.lotId === currentLotId || lot.lifecycleStatusCode === 'ACTIVE') return 'current';
  return 'waiting';
};

export const buildRoundSummary = (
  lots: readonly Lot[],
  results: readonly ProductionResult[] | null,
  currentLotId: number | null,
  carried: readonly { lot: Lot; carriedQty: number; isFinished?: boolean }[] = [],
): RoundSummary => {
  const carriedQtyById = new Map(carried.map(({ lot, carriedQty }) => [lot.lotId, carriedQty]));
  const finishedIds = new Set(
    carried.filter((one) => one.isFinished === true).map(({ lot }) => lot.lotId),
  );
  const byId = (a: Lot, b: Lot): number => a.lotId - b.lotId;
  const roundLots = [
    ...carried.map(({ lot }) => lot).sort(byId),
    ...lots
      .filter((lot) => (lot.parentLotId ?? null) === null && !carriedQtyById.has(lot.lotId))
      .sort(byId),
  ];
  const good = new Map<number, number>();
  const defect = new Map<number, number>();
  const enteredAt = new Map<number, string>();
  let unassigned = 0;

  const noteEntered = (lotId: number, at: string): void => {
    const previous = enteredAt.get(lotId);
    if (previous === undefined || Date.parse(at) > Date.parse(previous)) enteredAt.set(lotId, at);
  };

  for (const result of results ?? []) {
    const allocations = result.lotAllocations ?? [];
    const at = result.recordedAt ?? result.occurredAt;
    for (const allocation of allocations) {
      good.set(allocation.lotId, (good.get(allocation.lotId) ?? 0) + allocation.allocatedQty);
      noteEntered(allocation.lotId, at);
    }
    const defectQty = (result.defects ?? []).reduce((sum, row) => sum + row.qty, 0);
    if (defectQty === 0) continue;
    const firstLotId = allocations[0]?.lotId;
    if (firstLotId === undefined) unassigned += defectQty;
    else defect.set(firstLotId, (defect.get(firstLotId) ?? 0) + defectQty);
  }

  const rows = roundLots.map((lot, index): RoundRow => ({
    lotId: lot.lotId,
    lotNo: lot.lotNo,
    round: index + 1,
    plannedQty: lot.initialQty,
    carriedQty: carriedQtyById.get(lot.lotId) ?? 0,
    goodQty: results === null ? null : (good.get(lot.lotId) ?? 0),
    defectQty: results === null ? null : (defect.get(lot.lotId) ?? 0),
    enteredAt: enteredAt.get(lot.lotId) ?? null,
    state: finishedIds.has(lot.lotId) ? 'done' : stateOf(lot, currentLotId),
  }));

  return {
    rows,
    unassignedDefectQty: results === null ? null : unassigned,
    doneCount: rows.filter((row) => row.state === 'done').length,
  };
};
