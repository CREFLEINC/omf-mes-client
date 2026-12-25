import { describe, expect, it } from 'vitest';

import {
  checkDraft,
  toReplacementBody,
  type TransferReplacementCandidate,
} from './transfer-replacement';

const candidate = (
  id: number,
  over: Partial<TransferReplacementCandidate> = {},
): TransferReplacementCandidate => ({
  returnStockTransferId: id,
  returnStockTransferNo: `ST-SYN-${String(id)}`,
  shippedAt: '2026-12-20T03:00:00Z',
  itemId: 1,
  returnPlanCode: 'EXCHANGE',
  nonconformanceId: id,
  nonconformanceNo: `NC-SYN-${String(id)}`,
  returnedQty: 50,
  thisTransferQty: 0,
  maxQty: 50,
  ...over,
});

describe('공장간 교환품 연결', () => {
  it('빈칸과 0은 빼고, 다른 품목에 이어진 수량은 그대로 다시 보낸다', () => {
    const all = [
      candidate(1),
      candidate(2),
      candidate(3, { itemId: 2, thisTransferQty: 7 }),
      candidate(4, { itemId: 2 }),
    ];
    expect(toReplacementBody(all, 1, { 1: '1,000', 2: '' })).toEqual({
      replacements: [
        { returnStockTransferId: 1, qty: 1000 },
        { returnStockTransferId: 3, qty: 7 },
      ],
    });
  });

  it('줄 한도, 숫자 아닌 값, 받은 수량 초과를 막는다', () => {
    const rows = [candidate(1), candidate(2)];
    const badIds = (draft: Record<number, string>, received = 60) =>
      checkDraft(rows, draft, received, 'EA').map((error) => error.returnStockTransferId);
    expect(badIds({ 1: '51' })).toEqual([1]);
    expect(badIds({ 1: 'x', 2: '-1' })).toEqual([1, 2]);
    expect(badIds({ 1: '40', 2: '30' })).toEqual([null]);
    expect(badIds({ 1: '30', 2: '30' })).toEqual([]);
  });
});
