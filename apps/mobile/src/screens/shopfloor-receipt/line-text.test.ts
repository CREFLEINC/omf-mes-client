import { describe, expect, it } from 'vitest';

import { lineTextOf, type GoodsIssue } from './receipt';

const issueFor = (...lineIds: (number | null)[]) =>
  ({
    demandWorkOrders: lineIds.map((productionLineId, index) => ({
      workOrderId: index + 1,
      productionLine:
        productionLineId === null
          ? null
          : { productionLineId, lineName: `조립 ${String(productionLineId)}라인`, nameVi: null },
    })),
  }) as GoodsIssue;

describe('받을 자재의 생산라인 이름', () => {
  it('출고를 모두 합쳐 W/O가 아니라 라인 수로 센다', () => {
    expect(lineTextOf([issueFor(1, 1), issueFor(1)])).toBe('조립 1라인');
    expect(lineTextOf([issueFor(1, 2), issueFor(2, 3)])).toBe('조립 1라인 외 2');
  });

  it('라인을 모르거나 옛 서버라 칸이 없으면 이름을 만들지 않는다', () => {
    expect(lineTextOf([issueFor(), issueFor(null)])).toBeNull();
    expect(lineTextOf([{}])).toBeNull();
  });
});
