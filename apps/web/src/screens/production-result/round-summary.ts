import type { components } from '@omf-mes/api-client';

type Lot = components['schemas']['Lot'];
type ProductionResult = components['schemas']['ProductionResult'];

/** LOT 한 줄의 상태 — 마감 · 지금 넣는 LOT · 아직 시작 전 · 마감 때 폐번된 미달 슬롯. */
export type RoundState = 'done' | 'current' | 'waiting' | 'voided';

export interface RoundRow {
  lotId: number;
  lotNo: string;
  /** 행 번호 「No.」(1부터) — LOT 을 만든 차례다. 차수라 부르지 않는다(사용자 지시 2026-12-09). */
  round: number;
  /** 그 LOT 의 기준 수량(선발행 때 정한 수량). */
  plannedQty: number;
  /** 실적 배분으로 센 양품 · 불량. 실적을 다 받지 못했으면 `null`(모른다). */
  goodQty: number | null;
  defectQty: number | null;
  state: RoundState;
}

export interface RoundSummary {
  rows: RoundRow[];
  /** 양품 없이 불량만 등록한 실적 — 어느 LOT 에도 붙지 않는다. 실적을 다 받지 못했으면 `null`. */
  unassignedDefectQty: number | null;
  doneCount: number;
}

const stateOf = (lot: Lot, currentLotId: number | null): RoundState => {
  if (lot.lifecycleStatusCode === 'VOIDED') return 'voided';
  if ((lot.completedAt ?? null) !== null) return 'done';
  if (lot.lotId === currentLotId || lot.lifecycleStatusCode === 'ACTIVE') return 'current';
  return 'waiting';
};

/**
 * 작업지시의 LOT별 현황(사용자 지시 2026-12-09) — LOT 마다 기준 · 양품 · 불량 · 상태.
 *
 * - 줄은 부모 없는 LOT(제품 분리 자식 제외)을 만든 차례(lotId 오름차순)로 세우고 1부터 번호를 매긴다.
 * - 양품은 실적(정정 체인의 끝)의 LOT 배분을 더한다. 불량은 LOT 에 배분되지 않으므로 그 실적의 첫 배분 LOT 에 붙인다.
 *   배분이 없는 실적(양품 0 · 불량만)의 불량은 `unassignedDefectQty` 로 따로 낸다.
 * - `results` 가 `null` 이면(못 받음 · 한 쪽을 넘김) 수량을 모른다고 둔다 — 일부만 더한 값을 보이지 않는다.
 */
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
