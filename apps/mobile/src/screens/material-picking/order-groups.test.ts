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
    const groups = groupOrdersByDue(
      [
        order({ pickingOrderId: 5, issueWorkDate: '2026-12-21' }),
        order({ pickingOrderId: 4, planDate: '2026-12-16', plannedShift: NIGHT_SHIFT }),
        order({ pickingOrderId: 3, planDate: '2026-12-16', plannedShift: DAY_SHIFT }),
        order({ pickingOrderId: 2 }),
        order({ pickingOrderId: 1, planDate: '2026-12-15', plannedShift: DAY_SHIFT }),
      ],
      TODAY,
    );

    expect(groups.map((group) => group.orders.map((each) => each.pickingOrderId))).toEqual([
      [1],
      [3],
      [4],
      [5],
      [2],
    ]);
  });

  it('같은 묶음 안에서는 먼저 만든 요청이 위에 온다', () => {
    const groups = groupOrdersByDue(
      [
        order({ pickingOrderId: 9, issueWorkDate: '2026-12-21' }),
        order({ pickingOrderId: 7, issueWorkDate: '2026-12-21' }),
        order({ pickingOrderId: 8, issueWorkDate: '2026-12-21' }),
      ],
      TODAY,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]?.orders.map((each) => each.pickingOrderId)).toEqual([7, 8, 9]);
  });

  it('같은 날 안에서는 도착 기한이 이른 요청, 그다음 먼저 요청한 것이 위에 온다', () => {
    const groups = groupOrdersByDue(
      [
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
      ],
      TODAY,
    );

    expect(groups).toHaveLength(1);
    expect(groups[0]?.orders.map((each) => each.pickingOrderId)).toEqual([5, 4, 3, 2, 1]);
  });

  it('날짜가 지난 묶음은 지난 날수를 알고, 오늘과 앞날은 0 이다', () => {
    const groups = groupOrdersByDue(
      [
        order({ pickingOrderId: 1, requiredAt: '2026-12-18T17:00:00Z' }),
        order({ pickingOrderId: 2, issueWorkDate: TODAY }),
        order({ pickingOrderId: 3, planDate: '2026-12-23' }),
        order({ pickingOrderId: 4 }),
      ],
      TODAY,
    );

    expect(groups.map((group) => [group.day, group.daysLate])).toEqual([
      ['2026-12-19', 2],
      [TODAY, 0],
      ['2026-12-23', 0],
      [null, 0],
    ]);
  });

  it('긴급 요청은 도착 기한이 늦어도 따로 묶어 맨 앞에 놓고 나머지 순서는 그대로 둔다', () => {
    const groups = groupOrdersByDue(
      [
        order({ pickingOrderId: 1, requiredAt: '2026-12-19T01:00:00Z' }),
        order({ pickingOrderId: 2, requiredAt: '2026-12-23T03:00:00Z', urgent: true }),
        order({ pickingOrderId: 3, requiredAt: '2026-12-23T01:00:00Z' }),
        order({ pickingOrderId: 4, requiredAt: '2026-12-22T01:00:00Z', urgent: true }),
      ],
      TODAY,
    );

    expect(
      groups.map((group) => [group.isUrgent, group.day, group.orders[0]?.pickingOrderId]),
    ).toEqual([
      [true, '2026-12-22', 4],
      [true, '2026-12-23', 2],
      [false, '2026-12-19', 1],
      [false, '2026-12-23', 3],
    ]);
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

  it('창고로 가는 요청도 자재를 쓸 W/O 의 생산라인이 한 곳이면 그 생산라인을 보인다', () => {
    const warehouse = { warehouseId: 21, warehouseCode: 'WH21', warehouseName: '생산 창고' };

    expect(
      destinationOf(
        order({ toWarehouse: warehouse, demandWorkOrders: [demand(1, 'OP2'), demand(2, 'OP2')] }),
        '작업지시',
      ),
    ).toBe('OP2');
  });

  it('생산라인이 여러 곳이거나 없으면 지금처럼 도착 창고를 보인다', () => {
    const warehouse = { warehouseId: 21, warehouseCode: 'WH21', warehouseName: '생산 창고' };

    expect(
      destinationOf(
        order({ toWarehouse: warehouse, demandWorkOrders: [demand(1, 'OP2'), demand(2, 'OP4')] }),
        '작업지시',
      ),
    ).toBe('WH21');
    expect(destinationOf(order({ toWarehouse: warehouse, demandWorkOrders: [] }), '작업지시')).toBe(
      'WH21',
    );
    expect(
      destinationOf(
        order({ toWarehouse: warehouse, demandWorkOrders: [demand(1, null)] }),
        '작업지시',
      ),
    ).toBe('WH21');
  });
});
