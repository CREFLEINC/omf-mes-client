import { describe, expect, it } from 'vitest';

import { receiptLine } from './fixtures';
import { toReceiptLineStatus, toReceiptLineView } from './types';

describe('toReceiptLineStatus', () => {
  it('출고량을 그대로 받았으면 수령 완료다', () => {
    expect(toReceiptLineStatus({ receivedQty: 100, varianceQty: 0 })).toBe('matched');
  });

  it('일부만 받았으면 부족이다', () => {
    expect(toReceiptLineStatus({ receivedQty: 180, varianceQty: 20 })).toBe('short');
  });

  it('한 개도 받지 못했으면 미수령이다', () => {
    expect(toReceiptLineStatus({ receivedQty: 0, varianceQty: 50 })).toBe('none');
  });

  it('출고량이 0이라 차이도 0인 줄을 수령 완료로 읽지 않는다', () => {
    expect(toReceiptLineStatus({ receivedQty: 0, varianceQty: 0 })).toBe('none');
  });

  it('차이가 음수여도 부족이라 말하지 않는다', () => {
    expect(toReceiptLineStatus({ receivedQty: 120, varianceQty: -20 })).toBe('matched');
  });
});

describe('toReceiptLineView', () => {
  it('계약 응답을 화면 타입으로 옮기고 상태를 함께 담는다', () => {
    const view = toReceiptLineView(
      receiptLine({ issuedQty: 200, receivedQty: 180, varianceQty: 20 }),
    );

    expect(view).toMatchObject({
      shopfloorReceiptLineId: 7101,
      itemId: 7201,
      lotId: 7301,
      issuedQty: 200,
      receivedQty: 180,
      varianceQty: 20,
      status: 'short',
    });
  });

  it('응답이 실어 준 LOT 번호·품목 코드·품목 이름을 함께 옮긴다', () => {
    const view = toReceiptLineView(receiptLine());

    expect(view).toMatchObject({
      lotNo: 'SAMPLE-LOT-0001',
      itemCode: 'SAMPLE-MAT-A',
      itemName: '예시 자재 A',
    });
  });

  it('응답에 없으면 비운 채로 옮긴다 — 번호로 메우지 않는다', () => {
    const { lotNo: _lotNo, itemCode: _itemCode, itemName: _itemName, ...bare } = receiptLine();

    const view = toReceiptLineView(bare as Parameters<typeof toReceiptLineView>[0]);

    expect(view.lotNo).toBeUndefined();
    expect(view.itemCode).toBeUndefined();
    expect(view.itemName).toBeUndefined();
  });
});
