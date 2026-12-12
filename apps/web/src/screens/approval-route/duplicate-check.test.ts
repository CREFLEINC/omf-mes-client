import { describe, expect, it } from 'vitest';

import { judgeDuplicate, takenApprovalTypeCodes, type DuplicateProbe } from './duplicate-check';
import type { ApprovalRoute } from './types';

const route = (overrides: Partial<ApprovalRoute> = {}): ApprovalRoute => ({
  approvalRouteId: 9001,
  approvalTypeCode: 'GOODS_ISSUE_DISPOSAL',
  businessUnitId: 9101,
  minValue: null,
  maxValue: null,
  isActive: true,
  stepCount: 2,
  inProgressCount: 0,
  ...overrides,
});

const probe = (
  items: ApprovalRoute[],
  overrides: Partial<DuplicateProbe> = {},
): DuplicateProbe => ({
  items,
  total: items.length,
  isLoading: false,
  isError: false,
  ...overrides,
});

describe('judgeDuplicate — 판정하지 못하는 갈래', () => {
  it('실패가 미도착보다 앞선다', () => {
    expect(judgeDuplicate(probe([], { isError: true, isLoading: true }), target())).toEqual({
      kind: 'unknown',
      reason: 'failed',
    });
  });

  it('아직 오지 않았으면 판정하지 않는다', () => {
    expect(judgeDuplicate(probe([], { isLoading: true }), target())).toEqual({
      kind: 'unknown',
      reason: 'loading',
    });
  });

  it('전체 건수가 받은 건수보다 많으면 잘린 것이다', () => {
    expect(judgeDuplicate(probe([route()], { total: 5 }), target({ selfRouteId: 9001 }))).toEqual({
      kind: 'unknown',
      reason: 'truncated',
    });
  });

  it('잘림이 중복 판정보다 앞선다', () => {
    expect(judgeDuplicate(probe([route()], { total: 5 }), target())).toEqual({
      kind: 'unknown',
      reason: 'truncated',
    });
  });
});

const target = (
  overrides: Partial<{ businessUnitId: number | null; selfRouteId: number | null }> = {},
) => ({ businessUnitId: 9101, selfRouteId: null, ...overrides });

describe('judgeDuplicate — 사업부 맞추기', () => {
  it('같은 사업부의 사용 중 결재선이 있으면 막는다', () => {
    expect(judgeDuplicate(probe([route()]), target())).toEqual({
      kind: 'blocked',
      existingCount: 1,
      existingRouteId: 9001,
    });
  });

  it('사업부가 다르면 중복이 아니다', () => {
    expect(judgeDuplicate(probe([route({ businessUnitId: 9102 })]), target())).toEqual({
      kind: 'clear',
    });
  });

  it('전 사업부 공통끼리만 맞는다', () => {
    const rows = [route({ approvalRouteId: 9001, businessUnitId: null })];

    expect(judgeDuplicate(probe(rows), target({ businessUnitId: null }))).toEqual({
      kind: 'blocked',
      existingCount: 1,
      existingRouteId: 9001,
    });
  });

  it('전 사업부 공통을 만들 때 사업부 지정본은 중복이 아니다', () => {
    expect(judgeDuplicate(probe([route()]), target({ businessUnitId: null }))).toEqual({
      kind: 'clear',
    });
  });

  it('사업부를 지정할 때 전 사업부 공통본은 중복이 아니다', () => {
    expect(judgeDuplicate(probe([route({ businessUnitId: null })]), target())).toEqual({
      kind: 'clear',
    });
  });
});

describe('judgeDuplicate — 자기 자신', () => {
  it('수정할 때 자기 행은 중복이 아니다', () => {
    expect(judgeDuplicate(probe([route()]), target({ selfRouteId: 9001 }))).toEqual({
      kind: 'clear',
    });
  });

  it('자기 행을 뺀 뒤에도 남은 것이 있으면 막는다', () => {
    const rows = [route({ approvalRouteId: 9001 }), route({ approvalRouteId: 9002 })];

    expect(judgeDuplicate(probe(rows), target({ selfRouteId: 9001 }))).toEqual({
      kind: 'blocked',
      existingCount: 1,
      existingRouteId: 9002,
    });
  });

  it('등록에는 자기 행이 없다', () => {
    expect(judgeDuplicate(probe([]), target({ selfRouteId: null }))).toEqual({ kind: 'clear' });
  });
});

describe('judgeDuplicate — 「활성 중복」의 뜻', () => {
  it('사용 중지된 결재선은 중복이 아니다', () => {
    expect(judgeDuplicate(probe([route({ isActive: false })]), target())).toEqual({
      kind: 'clear',
    });
  });

  it('여러 건이면 건수를 함께 낸다', () => {
    const rows = [route({ approvalRouteId: 9001 }), route({ approvalRouteId: 9002 })];

    expect(judgeDuplicate(probe(rows), target())).toEqual({
      kind: 'blocked',
      existingCount: 2,
      existingRouteId: 9001,
    });
  });

  it('막을 때 기존 결재선 번호를 함께 낸다', () => {
    const judged = judgeDuplicate(probe([route({ approvalRouteId: 9007 })]), target());

    expect(judged).toMatchObject({ kind: 'blocked', existingRouteId: 9007 });
  });
});

describe('takenApprovalTypeCodes', () => {
  it('그 사업부의 사용 중 결재선 유형만 고른다', () => {
    const taken = takenApprovalTypeCodes(
      probe([
        route({ approvalTypeCode: 'PURCHASE_ORDER', businessUnitId: 9101 }),
        route({ approvalRouteId: 9002, approvalTypeCode: 'SHIPMENT_CANCEL', businessUnitId: 9102 }),
        route({ approvalRouteId: 9003, approvalTypeCode: 'INVENTORY_ADJUSTMENT', isActive: false }),
      ]),
      9101,
    );

    expect([...taken]).toEqual(['PURCHASE_ORDER']);
  });

  it('전체 사업부(null)는 사업부 없는 결재선만 본다 — 비운 값과 없는 값은 같은 뜻', () => {
    const items = [
      route({ approvalTypeCode: 'PURCHASE_ORDER', businessUnitId: null }),
      route({ approvalRouteId: 9002, approvalTypeCode: 'SHIPMENT_CANCEL' }),
    ];
    delete (items[1] as Partial<ApprovalRoute>).businessUnitId;
    items.push(
      route({
        approvalRouteId: 9003,
        approvalTypeCode: 'INVENTORY_ADJUSTMENT',
        businessUnitId: 9101,
      }),
    );

    expect([...takenApprovalTypeCodes(probe(items), null)].sort()).toEqual([
      'PURCHASE_ORDER',
      'SHIPMENT_CANCEL',
    ]);
  });

  it('불러오는 중 · 실패 · 잘림이면 아무것도 빼지 않는다', () => {
    const items = [route({ approvalTypeCode: 'PURCHASE_ORDER', businessUnitId: null })];

    expect(takenApprovalTypeCodes(probe(items, { isLoading: true }), null).size).toBe(0);
    expect(takenApprovalTypeCodes(probe(items, { isError: true }), null).size).toBe(0);
    expect(takenApprovalTypeCodes(probe(items, { total: 101 }), null).size).toBe(0);
    expect(takenApprovalTypeCodes(probe(items), null).has('PURCHASE_ORDER')).toBe(true);
  });
});
