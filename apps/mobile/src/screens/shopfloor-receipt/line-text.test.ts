import { describe, expect, it } from 'vitest';

import { demandLineOf, requestDateOf, type GoodsIssue } from './receipt';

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
  it('W/O가 아니라 라인 수로 센다', () => {
    expect(demandLineOf(issueFor(1, 1))).toEqual({ name: '조립 1라인', more: '' });
    expect(demandLineOf(issueFor(1, 2, 2, 3))).toEqual({ name: '조립 1라인', more: '외 2' });
  });

  it('라인을 모르거나 옛 서버라 칸이 없으면 이름을 만들지 않는다', () => {
    expect(demandLineOf(issueFor(null))).toBeNull();
    expect(demandLineOf({})).toBeNull();
  });
});

describe('받을 자재의 요청 날짜', () => {
  it('요청번호에서 월과 일을 읽고, 날짜가 없는 번호는 비워 둔다', () => {
    expect(requestDateOf({ issueRequestNo: 'MIR-20270102-0001' })).toBe('01-02');
    expect(requestDateOf({ issueRequestNo: 'MIR-2026-000777' })).toBeNull();
    expect(requestDateOf({ issueRequestNo: null })).toBeNull();
  });
});
