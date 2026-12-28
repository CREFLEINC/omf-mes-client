import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { expandTargets, type DecisionLot } from './decision-lots';
import { resolvePlacements } from './placement';
import type { DecisionLotsQuery, PlacementQuery } from './queries';
import type { DisposalTarget } from './types';

const t = messages.productDisposalRequest.placement;

const target = (over: Partial<DisposalTarget> = {}): DisposalTarget => ({
  dispositionDecisionId: 7001,
  nonconformanceId: 3001,
  nonconformanceNo: 'NC-1',
  dispositionTypeCode: 'SCRAP',
  decisionQty: 20,
  uomId: 3,
  reason: '치수 불량',
  decidedByName: null,
  decidedAt: '2026-12-28T10:00:00+09:00',
  lotId: null,
  lotNo: null,
  itemId: 501,
  ...over,
});

const LOTS: DecisionLot[] = [
  { lotId: 25, lotNo: 'A-1', affectedQty: 10 },
  { lotId: 26, lotNo: 'A-2', affectedQty: 10 },
];
const lots = (): DecisionLotsQuery => ({ kind: 'loaded', lots: LOTS });
const stock =
  (qty: Record<number, number>) =>
  (lotId: number): PlacementQuery => ({
    kind: 'loaded',
    entries:
      qty[lotId] === undefined
        ? []
        : [{ lotId, warehouseId: 35, locationId: 75, onHandQty: qty[lotId], inTransitQty: 0 }],
  });
const linesOf = (result: ReturnType<typeof expandTargets>) =>
  result.kind === 'ready'
    ? result.targets.map((one) => [one.lotId, one.lotNo, one.decisionQty])
    : result;

describe('expandTargets — 판정을 LOT 줄로 편다', () => {
  it('LOT 이 하나인 판정은 그대로 둔다', () => {
    const one = target({ lotId: 9001, decisionQty: 40 });
    expect(expandTargets([one], () => ({ kind: 'pending' }), stock({}))).toEqual({
      kind: 'ready',
      targets: [one],
    });
  });

  it('LOT 이 여럿이면 LOT 마다 제 수량으로 한 줄씩 낸다', () => {
    expect(linesOf(expandTargets([target()], lots, stock({ 25: 10, 26: 10 })))).toEqual([
      [25, 'A-1', 10],
      [26, 'A-2', 10],
    ]);
  });

  it('창고에 넣지 않은 LOT 은 뺀다', () => {
    expect(linesOf(expandTargets([target()], lots, stock({ 25: 10 })))).toEqual([[25, 'A-1', 10]]);
    expect(linesOf(expandTargets([target()], lots, stock({ 25: 10, 26: 0 })))).toEqual([
      [25, 'A-1', 10],
    ]);
  });

  it('이동 중인 LOT 은 빼지 않는다 — 도착한 뒤에 함께 요청하게 한다', () => {
    const moving: PlacementQuery = {
      kind: 'loaded',
      entries: [{ lotId: 26, warehouseId: 35, locationId: 75, onHandQty: 0, inTransitQty: 10 }],
    };
    const entriesOf = (id: number) => (id === 26 ? moving : stock({ 25: 10 })(id));
    const result = expandTargets([target()], lots, entriesOf);

    expect(linesOf(result)).toHaveLength(2);
    expect(result.kind === 'ready' && resolvePlacements(result.targets, entriesOf)).toEqual({
      kind: 'blocked',
      reason: t.overOnHand('A-2'),
    });
  });

  it('모두 재고가 없으면 빼지 않는다 — 자리를 못 찾은 것으로 막히게 한다', () => {
    expect(linesOf(expandTargets([target()], lots, stock({})))).toHaveLength(2);
  });

  it('재고를 읽는 중이거나 못 읽은 LOT 을 재고 없음으로 치지 않는다', () => {
    expect(
      expandTargets([target()], lots, (id) =>
        id === 25 ? stock({ 25: 10 })(id) : { kind: 'pending' },
      ),
    ).toEqual({ kind: 'blocked', reason: t.pending });
    expect(
      linesOf(
        expandTargets([target()], lots, (id) =>
          id === 25 ? stock({ 25: 10 })(id) : { kind: 'failed' },
        ),
      ),
    ).toHaveLength(2);
  });

  it('LOT 목록을 읽는 중이거나 못 읽으면 막는다', () => {
    expect(expandTargets([target()], () => ({ kind: 'pending' }), stock({}))).toEqual({
      kind: 'blocked',
      reason: t.pending,
    });
    expect(expandTargets([target()], () => ({ kind: 'failed' }), stock({}))).toEqual({
      kind: 'blocked',
      reason: t.failed,
      isRetryable: true,
    });
  });

  it('일부 수량만 판정한 건은 LOT 별로 나누지 않고 막는다', () => {
    expect(expandTargets([target({ decisionQty: 15 })], lots, stock({ 25: 10, 26: 10 }))).toEqual({
      kind: 'blocked',
      reason: t.lotMissing,
    });
  });
});
