import type { components } from '@omf-mes/api-client';

type Lot = components['schemas']['Lot'];
type ProductionResult = components['schemas']['ProductionResult'];

export type RoundState = 'done' | 'current' | 'waiting' | 'voided';

export interface RoundRow {
  lotId: number;
  lotNo: string;
  round: number;
  plannedQty: number;
  goodQty: number | null;
  defectQty: number | null;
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
): RoundSummary => {
  const roundLots = lots
    .filter((lot) => (lot.parentLotId ?? null) === null)
    .sort((a, b) => a.lotId - b.lotId);
  const good = new Map<number, number>();
  const defect = new Map<number, number>();
  let unassigned = 0;

  for (const result of results ?? []) {
    const allocations = result.lotAllocations ?? [];
    for (const allocation of allocations) {
      good.set(allocation.lotId, (good.get(allocation.lotId) ?? 0) + allocation.allocatedQty);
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
    goodQty: results === null ? null : (good.get(lot.lotId) ?? 0),
    defectQty: results === null ? null : (defect.get(lot.lotId) ?? 0),
    state: stateOf(lot, currentLotId),
  }));

  return {
    rows,
    unassignedDefectQty: results === null ? null : unassigned,
    doneCount: rows.filter((row) => row.state === 'done').length,
  };
};
