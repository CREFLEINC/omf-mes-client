import { describe, expect, it } from 'vitest';

import { actionsOf } from './adjust-history-pane';

type Adjustment = Parameters<typeof actionsOf>[0];
type Approval = Parameters<typeof actionsOf>[1];

const adjustment = (adjustedAt: string | null) =>
  ({ inventoryAdjustmentId: 1, adjustedAt }) as unknown as Adjustment;
const approval = (statusCode: string): Approval =>
  ({ kind: 'ready', detail: { request: { statusCode } } }) as unknown as Approval;

/** 조정 이력 상세의 단추(명세 4-2) — 결재 상태마다 하나의 갈래. */
describe('actionsOf', () => {
  it('전기된 전표에는 단추가 없다', () => {
    expect(actionsOf(adjustment('2026-12-03T01:00:00Z'), { kind: 'none' })).toBe('none');
    expect(actionsOf(adjustment('2026-12-03T01:00:00Z'), approval('APPROVED'))).toBe('none');
  });

  it('결재가 없으면 [조정 상신] · [승인 없이 전기]', () => {
    expect(actionsOf(adjustment(null), { kind: 'none' })).toBe('submitOrPost');
  });

  it('결재 대기면 기다린다는 안내만', () => {
    expect(actionsOf(adjustment(null), approval('PENDING'))).toBe('waiting');
  });

  it('승인이면 [재고 전기]', () => {
    expect(actionsOf(adjustment(null), approval('APPROVED'))).toBe('post');
  });

  it('반려면 다시 [조정 상신]', () => {
    expect(actionsOf(adjustment(null), approval('REJECTED'))).toBe('resubmit');
  });

  it('결재를 읽는 중이거나 못 읽었으면 단추를 세우지 않는다', () => {
    expect(actionsOf(adjustment(null), { kind: 'loading' })).toBe('none');
    expect(actionsOf(adjustment(null), { kind: 'failed' })).toBe('none');
  });
});
