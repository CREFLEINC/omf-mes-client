import { describe, expect, it } from 'vitest';

import { goodsReceipt, goodsReceiptLine } from './fixtures';
import { toGoodsIssueRequest, toResendable, toReturnLines } from './issue-request';
import { EMPTY_LINE_DRAFT, setDraftQty, toggleLineSelection } from './line-draft';
import type { BalanceSource } from './on-hand';
import { pendingInWarehouse, withPendingFollowUp, type PendingReturnLine } from './pending-returns';
import { toReturnLineRows } from './return-selection';
import { EMPTY_RETURN_DRAFT } from './types';

const LINE = goodsReceiptLine();

const balances = (byLocation: Record<number, number>): BalanceSource => ({
  isError: false,
  truncated: false,
  items: [
    {
      itemId: LINE.itemId,
      isLoading: false,
      isError: false,
      truncated: false,
      entries: Object.entries(byLocation).map(([locationId, onHandQty]) => ({
        lotId: LINE.lotId,
        locationId: Number(locationId),
        onHandQty,
        uomId: LINE.uomId,
      })),
    },
  ],
});

const pending = (overrides: Partial<PendingReturnLine> = {}): PendingReturnLine => ({
  goodsIssueNo: 'GI-1',
  sourceDocumentTypeCode: 'GOODS_RECEIPT',
  sourceDocumentId: 9001,
  warehouseId: 9701,
  lotId: LINE.lotId,
  locationId: 9801,
  qty: 6,
  ...overrides,
});

const rowOf = (qty: string, stock: Record<number, number>, lines: PendingReturnLine[]) => {
  const draft = setDraftQty(
    toggleLineSelection(EMPTY_LINE_DRAFT, LINE.goodsReceiptLineId),
    LINE.goodsReceiptLineId,
    qty,
  );
  const [row] = toReturnLineRows([LINE], draft, balances(stock), lines);

  if (row === undefined) throw new Error('줄이 없다');

  return row;
};

describe('확정 전 반품을 뺀 반품 한도', () => {
  it('보유 수량에서 확정 전 수량을 뺀 만큼만 받는다', () => {
    expect(rowOf('4', { 9801: 10 }, [pending()]).error).toBeUndefined();
    expect(rowOf('5', { 9801: 10 }, [pending()]).error).toBeDefined();
  });

  it('소수 수량도 남은 만큼을 그대로 받는다', () => {
    expect(rowOf('0.1', { 9801: 0.3 }, [pending({ qty: 0.2 })]).error).toBeUndefined();
  });

  it('남은 수량이 없으면 줄을 고를 수 없다', () => {
    const row = rowOf('1', { 9801: 6 }, [pending()]);

    expect(row.select.kind).toBe('blocked');
    expect(row.isSelected).toBe(false);
  });

  it('다른 LOT의 확정 전 반품은 빼지 않는다', () => {
    expect(rowOf('10', { 9801: 10 }, [pending({ lotId: 1 })]).error).toBeUndefined();
  });

  it('다른 창고에서 나갈 반품은 가려낸다', () => {
    expect(pendingInWarehouse([pending(), pending({ warehouseId: 1 })], 9701)).toHaveLength(1);
  });

  it('이미 등록한 위치의 수량을 피해 남은 위치에서 뺀다', () => {
    const row = rowOf('7', { 9801: 6, 9802: 5, 9803: 3 }, [pending()]);

    expect(
      toReturnLines([row]).map(({ sourceLocationId, issueQty }) => [sourceLocationId, issueQty]),
    ).toEqual([
      [9802, 5],
      [9803, 2],
    ]);
  });
});

describe('withPendingFollowUp', () => {
  const DISPOSITION = { dispositionDecisionId: 7001, decisionQty: 100, followUpQty: 10 };

  it('그 처분으로 등록한 확정 전 반품만 더한다', () => {
    const lines = [
      pending({ sourceDocumentTypeCode: 'DISPOSITION_DECISION', sourceDocumentId: 7001, qty: 30 }),
      pending({ sourceDocumentTypeCode: 'DISPOSITION_DECISION', sourceDocumentId: 7002, qty: 5 }),
      pending({ sourceDocumentTypeCode: 'GOODS_RECEIPT', sourceDocumentId: 7001, qty: 7 }),
    ];

    expect(withPendingFollowUp(DISPOSITION, lines).followUpQty).toBe(40);
  });

  it('소수 수량을 더해도 어긋난 끝자리가 남지 않는다', () => {
    const lines = [
      pending({ sourceDocumentTypeCode: 'DISPOSITION_DECISION', sourceDocumentId: 7001, qty: 0.2 }),
    ];

    expect(withPendingFollowUp({ ...DISPOSITION, followUpQty: 0.1 }, lines).followUpQty).toBe(0.3);
  });
});

describe('toResendable', () => {
  const requestAt = (now: string, issueQty = 3) => {
    const body = toGoodsIssueRequest({
      receipt: goodsReceipt(),
      lines: [{ itemId: 1, lotId: 2, issueQty, uomId: 3, sourceLocationId: 4 }],
      draft: {
        ...EMPTY_RETURN_DRAFT,
        supplier: '9901',
        codes: {
          issueType: 'SUPPLIER_RETURN',
          sourceDocumentType: 'GOODS_RECEIPT',
          destinationType: 'PARTNER',
          reason: 'OTHER',
        },
        issuedDate: '2026-08-06',
        issuedTime: '09:12',
      },
      now: new Date(now),
    });

    if (body === null) throw new Error('본문이 없다');

    return body;
  };

  it('누른 시각만 다르면 앞서 보낸 본문을 그대로 쓴다', () => {
    const first = requestAt('2026-08-06T02:00:00Z');

    expect(toResendable(first, requestAt('2026-08-06T02:01:00Z'))).toBe(first);
  });

  it('내용이 바뀌면 새 본문을 쓴다', () => {
    const changed = requestAt('2026-08-06T02:01:00Z', 4);

    expect(toResendable(requestAt('2026-08-06T02:00:00Z'), changed)).toBe(changed);
    expect(toResendable(null, changed)).toBe(changed);
  });
});
