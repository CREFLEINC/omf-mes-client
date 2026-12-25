import { describe, expect, it } from 'vitest';
import { messages } from '@omf-mes/i18n';

import {
  describeReturnSource,
  pickReturnDisposition,
  plannedReplacementOf,
  remainingReturnQty,
  returnSourceBlockReason,
  type ReturnDisposition,
} from './return-source';

const t = messages.supplierReturn.returnSource;

const decision = (
  dispositionDecisionId: number,
  decisionQty: number,
  followUpQty: number,
): ReturnDisposition => ({ dispositionDecisionId, decisionQty, followUpQty });

describe('반품 원천 고르기', () => {
  const dispositions = new Map([
    [1, decision(7001, 20, 0)],
    [2, decision(7001, 20, 0)],
    [3, decision(7002, 5, 0)],
  ]);

  it('반품 처분이 없는 LOT 만 고르면 입고 전표가 원천이다', () => {
    expect(describeReturnSource([8, 9], dispositions)).toEqual({ kind: 'receipt' });
  });

  it('같은 반품 처분의 LOT 만 고르면 그 처분이 원천이다', () => {
    expect(describeReturnSource([1, 2], dispositions)).toEqual({
      kind: 'disposition',
      disposition: decision(7001, 20, 0),
    });
  });

  it('처분이 있는 LOT 과 없는 LOT, 서로 다른 처분의 LOT 은 함께 보내지 않는다', () => {
    expect(describeReturnSource([1, 9], dispositions).kind).toBe('mixed');
    expect(describeReturnSource([1, 3], dispositions).kind).toBe('mixed');
  });

  it('반품 구분이 대체입고 예정을 정한다', () => {
    expect(plannedReplacementOf({ returnPlanCode: 'RETURN_ONLY' })).toBe(false);
    expect(plannedReplacementOf({ returnPlanCode: 'EXCHANGE' })).toBe(true);
    expect(plannedReplacementOf({ returnPlanCode: 'SUPPLIER_REWORK' })).toBe(true);
    expect(plannedReplacementOf({ returnPlanCode: null })).toBeUndefined();
  });

  it('남은 수량이 있는 처분을 먼저 고른다', () => {
    expect(pickReturnDisposition([decision(1, 10, 10), decision(2, 10, 4)])).toEqual(
      decision(2, 10, 4),
    );
    expect(pickReturnDisposition([])).toBeUndefined();
  });
});

describe('반품 처분 잔량 한도', () => {
  const gate = (source: ReturnDisposition, totalQty: number) =>
    returnSourceBlockReason({
      source: { kind: 'disposition', disposition: source },
      isLoading: false,
      totalQty,
    });

  it('잔량은 처분 수량에서 이미 출고한 수량을 뺀 값이다', () => {
    expect(remainingReturnQty(decision(1, 20, 14))).toBe(6);
    expect(remainingReturnQty(decision(1, 0.3, 0.1))).toBe(0.2);
  });

  it('잔량까지는 보내고 넘으면 막는다', () => {
    expect(gate(decision(1, 20, 14), 6)).toBeNull();
    expect(gate(decision(1, 20, 14), 7)).toBe(t.overRemaining(6));
    expect(gate(decision(1, 20, 20), 1)).toBe(t.settled);
  });

  it('처분을 확인하는 중이거나 원천이 섞이면 막는다', () => {
    const base = { source: { kind: 'receipt' } as const, totalQty: 1 };

    expect(returnSourceBlockReason({ ...base, isLoading: true })).toBe(t.loading);
    expect(
      returnSourceBlockReason({ source: { kind: 'mixed' }, isLoading: false, totalQty: 1 }),
    ).toBe(t.mixed);
    expect(returnSourceBlockReason({ ...base, isLoading: false })).toBeNull();
  });
});
