import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { describeLineSelect } from './line-select';
import type { ReceiptLineView } from './types';

const t = messages.disposalIssue;

const line = (overrides: Partial<ReceiptLineView> = {}): ReceiptLineView => ({
  goodsReceiptLineId: 9401,
  itemId: 9301,
  lotId: 9601,
  receiptQty: 100,
  uomId: 9801,
  destinationLocationId: 9901,
  ...overrides,
});

describe('describeLineSelect', () => {
  it('다섯이 다 있고 수량이 양수면 고를 수 있다', () => {
    expect(describeLineSelect(line())).toEqual({ kind: 'selectable' });
  });

  it.each([
    ['품목', { itemId: 0 }],
    ['자재 LOT', { lotId: 0 }],
    ['단위', { uomId: -1 }],
    ['위치', { destinationLocationId: Number.NaN }],
  ])('%s 번호가 쓸 수 없는 값이면 막고 사유를 낸다', (_name, overrides) => {
    expect(describeLineSelect(line(overrides))).toEqual({
      kind: 'blocked',
      reason: t.reasons.lineMissingValues,
    });
  });

  it.each([0, -5])('입고 수량이 %s이면 막고 사유를 낸다', (receiptQty) => {
    expect(describeLineSelect(line({ receiptQty }))).toEqual({
      kind: 'blocked',
      reason: t.reasons.lineQtyNotPositive,
    });
  });

  it('값도 없고 수량도 0이면 값 없음을 먼저 말한다', () => {
    expect(describeLineSelect(line({ lotId: 0, receiptQty: 0 }))).toEqual({
      kind: 'blocked',
      reason: t.reasons.lineMissingValues,
    });
  });

  it('상태 코드를 실어 보내도 판정이 달라지지 않는다', () => {
    const withCodes = {
      ...line(),
      qualityStatusCode: 'SAMPLE_QUALITY_BLOCKED',
      inventoryStatusCode: 'SAMPLE_INVENTORY_BLOCKED',
    } as ReceiptLineView;

    expect(describeLineSelect(withCodes)).toEqual({ kind: 'selectable' });
  });
});
