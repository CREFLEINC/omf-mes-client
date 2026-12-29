import { describe, expect, it } from 'vitest';

import { previousOpenWorkOrder } from './previous-work-order';
import type { WorkOrder } from './types';

const row = (workOrderId: number, plannedStartAt: string, extra: Partial<WorkOrder> = {}) =>
  ({
    workOrderId,
    plannedStartAt,
    statusCode: 'IN_PROGRESS',
    processId: 1,
    workOrderTypeCode: 'STANDARD',
    ...extra,
  }) as WorkOrder;

const next = row(10, '2026-12-29T20:00:00+07:00', { statusCode: 'RELEASED' });

describe('먼저 마감할 앞 작업지시', () => {
  it('계획 시작이 앞선 진행 중 작업지시 가운데 가장 가까운 것을 고른다', () => {
    const rows = [
      row(1, '2026-12-28T20:00:00+07:00'),
      row(2, '2026-12-29T08:00:00+07:00'),
      row(3, '2026-12-30T08:00:00+07:00'),
      next,
    ];

    expect(previousOpenWorkOrder(rows, next)?.workOrderId).toBe(2);
  });

  it('중단, 긴급, 재작업, 다른 공정 작업지시는 고르지 않는다', () => {
    const at = '2026-12-29T08:00:00+07:00';
    const rows = [
      row(1, at, { statusCode: 'SUSPENDED' }),
      row(2, at, { workOrderTypeCode: 'EMERGENCY' }),
      row(3, at, { workOrderTypeCode: 'REWORK' }),
      row(4, at, { processId: 2 }),
    ];

    expect(previousOpenWorkOrder(rows, next)).toBeNull();
  });
});
