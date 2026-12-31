import { describe, expect, it } from 'vitest';

import { destinationOf, dueDayOf, groupOrdersByDue, groupOrdersPickingFirst } from './order-groups';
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

const TODAY = '2026-12-21';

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
    requiredAt: null,
    requestedAt: null,
    ...overrides,
  }) as PickingOrder;

const demand = (
  id: number,
  lineCode: string | null,
): NonNullable<PickingOrder['demandWorkOrders']>[number] => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  planDate: '2026-12-26',
  plannedStartAt: null,
  productionLine:
    lineCode === null
      ? null
      : { productionLineId: id, lineCode, lineName: `합성 ${lineCode}`, nameVi: null },
  item: null,
});

describe('피킹 요청을 먼저 처리할 차례로 묶는다', () => {
  it('계획 날짜가 있으면 그 날짜, 없으면 요청한 날짜로 본다', () => {
    expect(dueDayOf(order({ planDate: '2026-12-16', issueWorkDate: '2026-12-10' }))).toBe(
      '2026-12-16',
    );
    expect(dueDayOf(order({ issueWorkDate: '2026-12-21' }))).toBe('2026-12-21');
    expect(dueDayOf(order({}))).toBeNull();
  });

  it('도착 기한이 있으면 공장 날짜로 바꿔 가장 먼저 쓴다', () => {
    expect(
      dueDayOf(
        order({
          requiredAt: '2026-12-25T17:00:00Z',
          planDate: '2026-12-28',
          issueWorkDate: '2026-12-24',
        }),
      ),
    ).toBe('2026-12-26');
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

  it('같은 날 안에서는 도착 기한이 이른 요청, 그다음 먼저 요청한 것이 위에 온다', () => {
    const groups = groupOrdersByDue([
      order({ pickingOrderId: 1, issueWorkDate: '2026-12-21' }),
      order({
        pickingOrderId: 2,
        issueWorkDate: '2026-12-21',
        requestedAt: '2026-12-21T03:00:00Z',
      }),
      order({
        pickingOrderId: 3,
        issueWorkDate: '2026-12-21',
        requestedAt: '2026-12-21T01:00:00Z',
      }),
      order({ pickingOrderId: 4, requiredAt: '2026-12-21T09:00:00Z' }),
      order({ pickingOrderId: 5, requiredAt: '2026-12-21T02:00:00Z' }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.orders.map((each) => each.pickingOrderId)).toEqual([5, 4, 3, 2, 1]);
  });
});

describe('피킹 중인 요청을 맨 위에 놓는다', () => {
  it('집은 LOT 이 있는 요청을 한 묶음으로 올리고 나머지는 날짜 차례 그대로 둔다', () => {
    const groups = groupOrdersPickingFirst([
      order({ pickingOrderId: 1, planDate: '2026-12-15', pickedLotCount: 0 }),
      order({ pickingOrderId: 2, planDate: '2026-12-16', pickedLotCount: 0 }),
      order({ pickingOrderId: 3, planDate: '2026-12-18', pickedLotCount: 2 }),
      order({ pickingOrderId: 4, planDate: '2026-12-16', pickedLotCount: 1 }),
    ]);

    expect(groups.map((group) => group.orders.map((each) => each.pickingOrderId))).toEqual([
      [4, 3],
      [1],
      [2],
    ]);
  });

  it('피킹 중인 요청이 없으면 날짜 묶음만 놓는다', () => {
    const orders = [order({ planDate: '2026-12-15', pickedLotCount: 0 })];

    expect(groupOrdersPickingFirst(orders)).toEqual(groupOrdersByDue(orders));
  });
});

describe('피킹 요청의 도착', () => {
  it('생산라인, 받는 창고, 작업지시 차례로 고른다', () => {
    const line = { productionLineId: 1, lineCode: 'OP2', lineName: '조립 2', nameVi: null };
    const warehouse = { warehouseId: 21, warehouseCode: 'WH21', warehouseName: '생산 창고' };

    expect(destinationOf(order({ productionLine: line, toWarehouse: warehouse }), 'W/O')).toBe(
      '조립 2',
    );
    expect(destinationOf(order({ toWarehouse: warehouse }), 'W/O')).toBe('WH21');
    expect(destinationOf(order({ workOrderNo: 'WO-1' }), 'W/O')).toBe('W/O');
  });

  it('창고로 가는 요청도 자재를 쓸 W/O 의 생산라인이 한 곳이면 그 생산라인을 보인다', () => {
    const warehouse = { warehouseId: 21, warehouseCode: 'WH21', warehouseName: '생산 창고' };

    expect(
      destinationOf(
        order({ toWarehouse: warehouse, demandWorkOrders: [demand(1, 'OP2'), demand(1, 'OP2')] }),
        'W/O',
      ),
    ).toBe('합성 OP2');
  });

  it('생산라인이 여러 곳이거나 없으면 지금처럼 도착 창고를 보인다', () => {
    const warehouse = { warehouseId: 21, warehouseCode: 'WH21', warehouseName: '생산 창고' };

    expect(
      destinationOf(
        order({ toWarehouse: warehouse, demandWorkOrders: [demand(1, 'OP2'), demand(2, 'OP4')] }),
        'W/O',
      ),
    ).toBe('WH21');
    expect(destinationOf(order({ toWarehouse: warehouse, demandWorkOrders: [] }), 'W/O')).toBe(
      'WH21',
    );
    expect(
      destinationOf(order({ toWarehouse: warehouse, demandWorkOrders: [demand(1, null)] }), 'W/O'),
    ).toBe('WH21');
  });
});
