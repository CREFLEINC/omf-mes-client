import { describe, expect, it } from 'vitest';

import { destinationOf, dueDayOf, groupOrdersByDue } from './order-groups';
import type { PickingOrder } from './picking';

const DAY_SHIFT = {
  shiftId: 1,
  shiftCode: 'DAY',
  shiftName: 'DAY',
  startTime: '06:00:00',
  endTime: '18:00:00',
};
const NIGHT_SHIFT = {
  ...DAY_SHIFT,
  shiftId: 2,
  shiftCode: 'NIGHT',
  shiftName: 'NIGHT',
  startTime: '18:00:00',
};

const order = (overrides: Partial<PickingOrder>): PickingOrder =>
  ({
    pickingOrderId: 1,
    pickingOrderNo: 'PK-1',
    workOrderNo: null,
    issueWorkDate: null,
    planDate: null,
    plannedStartAt: null,
    plannedShift: null,
    productionLine: null,
    toWarehouse: null,
    ...overrides,
  }) as PickingOrder;

describe('피킹 요청을 먼저 처리할 차례로 묶는다', () => {
  it('계획 날짜가 있으면 그 날짜, 없으면 요청한 날짜로 본다', () => {
    expect(dueDayOf(order({ planDate: '2026-12-16', issueWorkDate: '2026-12-10' }))).toBe(
      '2026-12-16',
    );
    expect(dueDayOf(order({ issueWorkDate: '2026-12-21' }))).toBe('2026-12-21');
    expect(dueDayOf(order({}))).toBeNull();
  });

  it('날짜가 이른 묶음부터, 같은 날은 교대 시작이 이른 묶음부터 놓는다', () => {
    const groups = groupOrdersByDue([
      order({ pickingOrderId: 5, issueWorkDate: '2026-12-21' }),
      order({ pickingOrderId: 4, planDate: '2026-12-16', plannedShift: NIGHT_SHIFT }),
      order({ pickingOrderId: 3, planDate: '2026-12-16', plannedShift: DAY_SHIFT }),
      order({ pickingOrderId: 2 }),
      order({ pickingOrderId: 1, planDate: '2026-12-15', plannedShift: DAY_SHIFT }),
    ]);

    expect(groups.map((group) => group.orders.map((each) => each.pickingOrderId))).toEqual([
      [1],
      [3],
      [4],
      [5],
      [2],
    ]);
  });

  it('같은 묶음 안에서는 먼저 만든 요청이 위에 온다', () => {
    const groups = groupOrdersByDue([
      order({ pickingOrderId: 9, issueWorkDate: '2026-12-21' }),
      order({ pickingOrderId: 7, issueWorkDate: '2026-12-21' }),
      order({ pickingOrderId: 8, issueWorkDate: '2026-12-21' }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.orders.map((each) => each.pickingOrderId)).toEqual([7, 8, 9]);
  });
});

describe('피킹 요청의 도착', () => {
  it('생산라인, 받는 창고, 작업지시 차례로 고른다', () => {
    const line = { productionLineId: 1, lineCode: 'OP2', lineName: '조립 2', nameVi: null };
    const warehouse = { warehouseId: 21, warehouseCode: 'WH21', warehouseName: '생산 창고' };

    expect(destinationOf(order({ productionLine: line, toWarehouse: warehouse }), '작업지시')).toBe(
      'OP2',
    );
    expect(destinationOf(order({ toWarehouse: warehouse }), '작업지시')).toBe('WH21');
    expect(destinationOf(order({ workOrderNo: 'WO-1' }), '작업지시')).toBe('작업지시');
  });
});
