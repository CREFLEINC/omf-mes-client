import { describe, expect, it } from 'vitest';

import { demandLineCodes, mergeDemandWorkOrders, type DemandWorkOrder } from './demand-work-orders';

const workOrder = (id: number, lineCode: string | null): DemandWorkOrder => ({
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

describe('자재를 쓸 W/O 의 생산라인', () => {
  it('생산라인 코드를 처음 나온 순서로 한 번씩만 돌려준다', () => {
    expect(
      demandLineCodes([workOrder(1, 'SYN-L2'), workOrder(2, 'SYN-L1'), workOrder(3, 'SYN-L2')]),
    ).toEqual(['SYN-L2', 'SYN-L1']);
  });

  it('생산라인을 정하지 않은 W/O 는 건너뛴다', () => {
    expect(demandLineCodes([workOrder(1, null), workOrder(2, 'SYN-L1')])).toEqual(['SYN-L1']);
  });

  it('값을 주지 않는 서버와 빈 목록은 빈 목록이다', () => {
    expect(demandLineCodes(undefined)).toEqual([]);
    expect(demandLineCodes([])).toEqual([]);
  });
});

describe('여러 목록의 W/O 합치기', () => {
  it('같은 W/O 는 한 번만 남기고 처음 나온 순서를 지킨다', () => {
    const merged = mergeDemandWorkOrders([
      [workOrder(2, 'SYN-L1'), workOrder(1, 'SYN-L2')],
      undefined,
      [workOrder(1, 'SYN-L2'), workOrder(3, null)],
    ]);
    expect(merged.map((each) => each.workOrderId)).toEqual([2, 1, 3]);
  });
});
