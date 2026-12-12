import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { goodsReceiptLine } from './fixtures';
import { describeLineSelect, isLineSelectable } from './line-select';

const t = messages.supplierReturn;

describe('describeLineSelect — 값이 있는가만 본다', () => {
  it('다섯 값이 갖춰지고 입고 수량이 양수면 고를 수 있다', () => {
    expect(describeLineSelect(goodsReceiptLine())).toEqual({ kind: 'selectable' });
  });

  it('소수 수량도 고를 수 있다', () => {
    expect(describeLineSelect(goodsReceiptLine({ receiptQty: 12.5 }))).toEqual({
      kind: 'selectable',
    });
  });

  it('입고 수량이 0이면 사유와 함께 막힌다', () => {
    expect(describeLineSelect(goodsReceiptLine({ receiptQty: 0 }))).toEqual({
      kind: 'blocked',
      reason: t.reasons.lineQtyNotPositive,
    });
  });

  it('입고 수량이 음수여도 같은 사유로 막힌다', () => {
    expect(describeLineSelect(goodsReceiptLine({ receiptQty: -1 }))).toEqual({
      kind: 'blocked',
      reason: t.reasons.lineQtyNotPositive,
    });
  });

  const eachMissing: [string, Record<string, number>][] = [
    ['품목', { itemId: 0 }],
    ['자재 LOT', { lotId: 0 }],
    ['단위', { uomId: 0 }],
    ['위치', { destinationLocationId: 0 }],
  ];

  it.each(eachMissing)('%s 번호가 없으면 사유와 함께 막힌다', (_name, overrides) => {
    expect(describeLineSelect(goodsReceiptLine(overrides))).toEqual({
      kind: 'blocked',
      reason: t.reasons.lineMissingValues,
    });
  });

  it('값도 없고 수량도 0이면 값 없음을 먼저 낸다', () => {
    expect(describeLineSelect(goodsReceiptLine({ lotId: 0, receiptQty: 0 }))).toEqual({
      kind: 'blocked',
      reason: t.reasons.lineMissingValues,
    });
  });

  it('두 사유의 문구가 서로 다르다', () => {
    expect(t.reasons.lineMissingValues).not.toBe(t.reasons.lineQtyNotPositive);
  });

  it('판정이 보는 것은 다섯 값뿐이다', () => {
    const line = goodsReceiptLine();

    expect(Object.keys(line).sort()).toEqual([
      'destinationLocationId',
      'goodsReceiptLineId',
      'itemId',
      'lotId',
      'receiptQty',
      'uomId',
    ]);
  });
});

describe('isLineSelectable', () => {
  it('고를 수 있는 줄에 참을 낸다', () => {
    expect(isLineSelectable(goodsReceiptLine())).toBe(true);
  });

  it('막힌 줄에 거짓을 낸다', () => {
    expect(isLineSelectable(goodsReceiptLine({ receiptQty: 0 }))).toBe(false);
  });
});
