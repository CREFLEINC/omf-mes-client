import { describe, expect, it } from 'vitest';

import { issueRequestRowsOf, lineTextOf, type PickingOrder } from './issue-requests';

const TODAY = '2026-12-25';

const order = (overrides: Partial<PickingOrder>): PickingOrder =>
  ({
    pickingOrderId: 1,
    workOrderNo: null,
    issueWorkDate: null,
    planDate: null,
    plannedStartAt: null,
    productionLine: null,
    toWarehouse: null,
    requiredAt: null,
    requestedAt: null,
    leadItem: null,
    itemCount: 1,
    pickedLotCount: 0,
    stockAvailable: true,
    ...overrides,
  }) as PickingOrder;

const demand = (
  id: number,
  lineCode: string,
): NonNullable<PickingOrder['demandWorkOrders']>[number] => ({
  workOrderId: id,
  workOrderNo: `SYN-WO-${String(id)}`,
  planDate: null,
  plannedStartAt: null,
  productionLine: { productionLineId: id, lineCode, lineName: `합성 ${lineCode}`, nameVi: null },
  item: null,
});

describe('issueRequestRowsOf', () => {
  it('도착 기한이 이른 요청부터 놓고 기한 없는 요청은 맨 뒤에 둔다', () => {
    const rows = issueRequestRowsOf(
      [
        order({ pickingOrderId: 1 }),
        order({ pickingOrderId: 2, requiredAt: '2026-12-26T01:00:00Z' }),
        order({ pickingOrderId: 3, planDate: '2026-12-25' }),
        order({ pickingOrderId: 4, requiredAt: '2026-12-24T01:00:00Z' }),
      ],
      TODAY,
    );

    expect(rows.map((row) => row.pickingOrderId)).toEqual([4, 3, 2, 1]);
    expect(rows.map((row) => row.daysLeft)).toEqual([-1, 0, 1, null]);
  });

  it('같은 날이면 도착 시각이 이른 요청을 먼저 놓는다', () => {
    const rows = issueRequestRowsOf(
      [
        order({ pickingOrderId: 1, requiredAt: '2026-12-25T06:00:00Z' }),
        order({ pickingOrderId: 2, requiredAt: '2026-12-25T01:00:00Z' }),
      ],
      TODAY,
    );

    expect(rows.map((row) => row.pickingOrderId)).toEqual([2, 1]);
  });

  it('끝나지 않은 긴급 요청만 맨 앞에 놓고 끝난 긴급 요청은 도착 기한 자리에 둔다', () => {
    const rows = issueRequestRowsOf(
      [
        order({ pickingOrderId: 1, requiredAt: '2026-12-24T01:00:00Z' }),
        order({ pickingOrderId: 2, requiredAt: '2026-12-27T01:00:00Z', urgent: true }),
        order({
          pickingOrderId: 3,
          requiredAt: '2026-12-28T01:00:00Z',
          urgent: true,
          statusCode: 'POSTED',
        }),
        order({ pickingOrderId: 4, requiredAt: '2026-12-26T01:00:00Z', urgent: false }),
      ],
      TODAY,
    );

    expect(rows.map((row) => [row.pickingOrderId, row.isUrgent])).toEqual([
      [2, true],
      [1, false],
      [4, false],
      [3, false],
    ]);
  });

  it('도착 기한은 공장 날짜로 읽는다', () => {
    const [row] = issueRequestRowsOf([order({ requiredAt: '2026-12-24T18:00:00Z' })], TODAY);

    expect(row?.dueDay).toBe('2026-12-25');
    expect(row?.daysLeft).toBe(0);
  });

  it('생산라인과 작업지시는 원천 작업지시가 먼저고 없으면 자재를 쓸 작업지시에서 읽는다', () => {
    const [own, borrowed] = issueRequestRowsOf(
      [
        order({
          pickingOrderId: 1,
          workOrderNo: 'SYN-WO-9',
          productionLine: {
            productionLineId: 9,
            lineCode: 'L9',
            lineName: '합성 L9',
            nameVi: null,
          },
          demandWorkOrders: [demand(1, 'L1')],
        }),
        order({ pickingOrderId: 2, demandWorkOrders: [demand(1, 'L1'), demand(2, 'L2')] }),
      ],
      TODAY,
    );

    expect(own?.workOrderNos).toEqual(['SYN-WO-9']);
    expect(own && lineTextOf(own)).toBe('합성 L9');
    expect(borrowed?.workOrderNos).toEqual(['SYN-WO-1', 'SYN-WO-2']);
    expect(borrowed && lineTextOf(borrowed)).toBe('합성 L1 외 1');
  });

  it('집은 LOT 이 있으면 피킹 중, 집을 재고가 없으면 재고 없음으로 본다', () => {
    const states = issueRequestRowsOf(
      [
        order({ pickingOrderId: 1 }),
        order({ pickingOrderId: 2, stockAvailable: false }),
        order({ pickingOrderId: 3, pickedLotCount: 1, stockAvailable: false }),
      ],
      TODAY,
    ).map((row) => row.state);

    expect(states).toEqual(['WAITING', 'NO_STOCK', 'PICKING']);
  });
});
