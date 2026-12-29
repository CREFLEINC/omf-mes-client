import { describe, expect, it } from 'vitest';

import { addedQtyOf, carriedQtyOf, foreignLotIds, isCarriedLot, ownQtyOnLot } from './carried-lot';

const results = [
  { lotAllocations: [{ lotId: 9, allocatedQty: 200 }] },
  { lotAllocations: [{ lotId: 9, allocatedQty: 72 }] },
  { lotAllocations: [{ lotId: 11, allocatedQty: 672 }] },
  {},
];

describe('이어받은 LOT', () => {
  it('LOT의 원천 작업지시가 지금 작업지시와 다를 때만 이어받은 LOT이다', () => {
    const source = { workOrderId: 1, workOrderNo: 'WO-SYN-1', closed: true };

    expect(isCarriedLot({ sourceWorkOrder: source }, 2)).toBe(true);
    expect(isCarriedLot({ sourceWorkOrder: source }, 1)).toBe(false);
    expect(isCarriedLot({ sourceWorkOrder: null }, 2)).toBe(false);
    expect(isCarriedLot({}, 2)).toBe(false);
  });

  it('LOT 전체 양품에서 지금 작업지시의 실적을 뺀 만큼이 앞 교대 수량이다', () => {
    expect(ownQtyOnLot(results, 9)).toBe(272);
    expect(carriedQtyOf(672, 272)).toBe(400);
    expect(carriedQtyOf(0.3, 0.1)).toBe(0.2);
  });

  it('작업자가 넣은 전체 수량에서 앞 교대 수량을 빼 이번 실적으로 남긴다', () => {
    expect(addedQtyOf(672, 400)).toBe(272);
    expect(addedQtyOf(272, 400)).toBe(-128);
    expect(addedQtyOf(null, 400)).toBeNull();
  });

  it('실적은 있는데 이 작업지시가 발행하지 않은 LOT만 고른다', () => {
    expect(foreignLotIds(results, [{ lotId: 11 }])).toEqual([9]);
  });
});
