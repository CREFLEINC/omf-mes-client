import { describe, expect, it } from 'vitest';

import { blocksSubmit, lotReleaseState } from './lot-release';
import type { ProductionLotCandidate } from './types';

const lot = (overrides: Partial<ProductionLotCandidate> = {}): ProductionLotCandidate => ({
  lotId: 9001,
  lotNo: 'SYNTH-LOT-0001',
  itemId: 5001,
  initialQty: 500,
  uomId: 7001,
  statusCode: 'NORMAL',
  held: false,
  ...overrides,
});

describe('lotReleaseState', () => {
  it('고른 LOT이 없으면 판정하지 않는다', () => {
    expect(lotReleaseState(null)).toBeNull();
  });

  it('⛔ 보류 중이면 막는다 — 「긴급」이 품질 게이트를 우회하지 않는다', () => {
    const state = lotReleaseState(lot({ held: true }));

    expect(state).toEqual({ kind: 'held' });
    expect(blocksSubmit(state)).toBe(true);
  });

  it('⛔ 검사 대기면 막는다', () => {
    const state = lotReleaseState(lot({ statusCode: 'INSPECTION_PENDING' }));

    expect(state).toEqual({ kind: 'inspection-pending' });
    expect(blocksSubmit(state)).toBe(true);
  });

  it('검사 대기 코드를 밖에서 바꿔 넣을 수 있다', () => {
    expect(lotReleaseState(lot({ statusCode: 'AWAITING_QC' }), 'AWAITING_QC')).toEqual({
      kind: 'inspection-pending',
    });
    expect(lotReleaseState(lot({ statusCode: 'AWAITING_QC' }))).toEqual({
      kind: 'no-known-block',
    });
  });

  it('보류도 검사 대기도 아니면 아는 차단 사유가 없다', () => {
    const state = lotReleaseState(lot());

    expect(state).toEqual({ kind: 'no-known-block' });
    expect(blocksSubmit(state)).toBe(false);
  });

  it('⛔ 보류 여부를 못 받았으면 「보류 아님」으로 접지 않는다', () => {
    const state = lotReleaseState(lot({ held: undefined }));

    expect(state).toEqual({ kind: 'unknown-hold' });
  });

  it('보류 여부를 모른다고 확정을 막지는 않는다 — 최종 판정은 서버가 한다', () => {
    expect(blocksSubmit({ kind: 'unknown-hold' })).toBe(false);
  });

  it('판정이 없으면 막지 않는다', () => {
    expect(blocksSubmit(null)).toBe(false);
  });
});
