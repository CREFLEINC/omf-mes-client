import { messages } from '@omf-mes/i18n';

import type { DecisionLotsQuery, PlacementQuery } from './queries';
import type { DisposalTarget } from './types';

const t = messages.productDisposalRequest.placement;

export interface DecisionLot {
  lotId: number;
  lotNo: string | null;
  affectedQty: number;
}

export type ExpandedTargets =
  | { kind: 'ready'; targets: readonly DisposalTarget[] }
  | { kind: 'blocked'; reason: string; isRetryable?: boolean };

const QTY_TOLERANCE = 1e-6;

const hasNoStock = (query: PlacementQuery): boolean =>
  query.kind === 'loaded' &&
  query.entries.every((entry) => entry.onHandQty <= 0 && entry.inTransitQty <= 0);

/**
 * LOT 이 여럿인 판정은 `lotId` 가 비어 온다 — 부적합의 LOT 마다 한 줄로 편다(omf-all-around#530).
 * 창고에 넣지 않은 LOT 은 뺄 재고가 없어 줄에서 뺀다(이동 중인 LOT 은 빼지 않는다). 모두 재고가 없으면 그대로 두어 자리를 못 찾은 것으로 막힌다.
 * 일부 수량만 판정한 건은 어느 LOT 의 수량인지 알 수 없어 나누지 않고 막는다.
 */
export const expandTargets = (
  targets: readonly DisposalTarget[],
  lotsOf: (nonconformanceId: number) => DecisionLotsQuery,
  entriesOf: (lotId: number) => PlacementQuery,
): ExpandedTargets => {
  const expanded: DisposalTarget[] = [];

  for (const target of targets) {
    if (target.lotId !== null) {
      expanded.push(target);
      continue;
    }

    const query = lotsOf(target.nonconformanceId);

    if (query.kind === 'pending') return { kind: 'blocked', reason: t.pending };
    if (query.kind === 'failed') return { kind: 'blocked', reason: t.failed, isRetryable: true };

    const total = query.lots.reduce((sum, lot) => sum + lot.affectedQty, 0);
    if (query.lots.length === 0 || Math.abs(total - target.decisionQty) > QTY_TOLERANCE) {
      return { kind: 'blocked', reason: t.lotMissing };
    }

    if (query.lots.some((lot) => entriesOf(lot.lotId).kind === 'pending')) {
      return { kind: 'blocked', reason: t.pending };
    }

    const stocked = query.lots.filter((lot) => !hasNoStock(entriesOf(lot.lotId)));

    for (const lot of stocked.length === 0 ? query.lots : stocked) {
      expanded.push({
        ...target,
        lotId: lot.lotId,
        lotNo: lot.lotNo,
        decisionQty: lot.affectedQty,
      });
    }
  }

  return { kind: 'ready', targets: expanded };
};
