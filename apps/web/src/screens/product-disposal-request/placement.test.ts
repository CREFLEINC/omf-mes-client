import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { resolvePlacements, type PlacementEntry } from './placement';
import type { PlacementQuery } from './queries';
import type { DisposalTarget } from './types';

const t = messages.productDisposalRequest.placement;

const target = (over: Partial<DisposalTarget> = {}): DisposalTarget => ({
  dispositionDecisionId: 7001,
  nonconformanceId: 3001,
  nonconformanceNo: 'NC-2026-0071',
  dispositionTypeCode: 'SCRAP',
  decisionQty: 40,
  uomId: 3,
  reason: '재작업 불가',
  decidedByName: '김품질',
  decidedAt: '2026-09-07T10:00:00+09:00',
  lotId: 9001,
  lotNo: 'FG-0288',
  itemId: 501,
  ...over,
});

const loaded = (...entries: PlacementEntry[]): PlacementQuery => ({ kind: 'loaded', entries });

const seat = (over: Partial<PlacementEntry> = {}): PlacementEntry => ({
  lotId: 9001,
  warehouseId: 11,
  locationId: 77,
  onHandQty: 40,
  inTransitQty: 0,
  ...over,
});

describe('resolvePlacements — 폐기할 LOT 이 어디 있는가', () => {
  it('LOT 하나가 한 자리에 있으면 그 창고와 위치를 낸다', () => {
    const result = resolvePlacements([target()], () => loaded(seat()));

    expect(result).toEqual({
      kind: 'resolved',
      warehouseId: 11,
      placements: [{ lotId: 9001, warehouseId: 11, locationId: 77, onHandQty: 40 }],
    });
  });

  it('고른 것이 없으면 대상 선택을 사유로 막는다', () => {
    expect(resolvePlacements([], () => loaded(seat()))).toEqual({
      kind: 'blocked',
      reason: t.noTarget,
    });
  });

  it('LOT 을 못 받은 대상이 있으면 그것을 사유로 막는다', () => {
    expect(resolvePlacements([target({ lotId: null })], () => loaded(seat()))).toEqual({
      kind: 'blocked',
      reason: t.lotMissing,
    });
  });

  it('자리를 아직 못 받았으면 조회 중을 사유로 막는다', () => {
    expect(resolvePlacements([target()], () => ({ kind: 'pending' }))).toEqual({
      kind: 'blocked',
      reason: t.pending,
    });
  });

  it('조회가 실패하면 그것을 사유로 막고 다시 부를 수 있다고 표시한다', () => {
    expect(resolvePlacements([target()], () => ({ kind: 'failed' }))).toEqual({
      kind: 'blocked',
      reason: t.failed,
      isRetryable: true,
    });
  });

  it('자리가 비어 오면 못 찾음을 사유로 막는다', () => {
    expect(resolvePlacements([target()], () => loaded())).toEqual({
      kind: 'blocked',
      reason: t.notFound,
    });
  });

  it('창고나 위치가 빈 줄만 오면 못 찾음으로 막는다', () => {
    const result = resolvePlacements([target()], () =>
      loaded(seat({ warehouseId: null }), seat({ locationId: null })),
    );

    expect(result).toEqual({ kind: 'blocked', reason: t.notFound });
  });

  it('같은 위치가 소유 구분만 갈려 두 줄로 와도 한 자리로 본다', () => {
    const result = resolvePlacements([target()], () =>
      loaded(seat({ onHandQty: 25 }), seat({ onHandQty: 15 })),
    );

    expect(result).toEqual({
      kind: 'resolved',
      warehouseId: 11,
      placements: [{ lotId: 9001, warehouseId: 11, locationId: 77, onHandQty: 40 }],
    });
  });

  it('판정 수량이 보유량을 넘으면 그 LOT 을 이름으로 지목해 막는다', () => {
    const result = resolvePlacements([target({ decisionQty: 100 })], () =>
      loaded(seat({ onHandQty: 40 })),
    );

    expect(result).toEqual({ kind: 'blocked', reason: t.overOnHand('FG-0288') });
  });

  it('한 LOT 이 여러 자리에 있으면 나뉨을 사유로 막는다', () => {
    const result = resolvePlacements([target()], () =>
      loaded(seat({ locationId: 77 }), seat({ locationId: 78 })),
    );

    expect(result).toEqual({ kind: 'blocked', reason: t.split });
  });

  it('고른 대상이 서로 다른 창고에 있으면 섞임을 사유로 막는다', () => {
    const first = target({ dispositionDecisionId: 7001, lotId: 9001 });
    const second = target({ dispositionDecisionId: 7002, lotId: 9002 });

    const result = resolvePlacements([first, second], (lotId) =>
      lotId === 9001
        ? loaded(seat({ lotId: 9001, warehouseId: 11 }))
        : loaded(seat({ lotId: 9002, warehouseId: 12 })),
    );

    expect(result).toEqual({ kind: 'blocked', reason: t.mixedWarehouse });
  });

  it('같은 창고의 여러 LOT 은 자리를 모두 낸다', () => {
    const first = target({ dispositionDecisionId: 7001, lotId: 9001 });
    const second = target({ dispositionDecisionId: 7002, lotId: 9002 });

    const result = resolvePlacements([first, second], (lotId) =>
      lotId === 9001
        ? loaded(seat({ lotId: 9001, locationId: 77 }))
        : loaded(seat({ lotId: 9002, locationId: 78 })),
    );

    expect(result).toEqual({
      kind: 'resolved',
      warehouseId: 11,
      placements: [
        { lotId: 9001, warehouseId: 11, locationId: 77, onHandQty: 40 },
        { lotId: 9002, warehouseId: 11, locationId: 78, onHandQty: 40 },
      ],
    });
  });
});
