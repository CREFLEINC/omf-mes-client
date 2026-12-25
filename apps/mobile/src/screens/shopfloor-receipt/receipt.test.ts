import { describe, expect, it } from 'vitest';

import {
  blankLineNumbers,
  canConfirm,
  type DraftLine,
  type GoodsIssue,
  type GoodsIssueLine,
  groupWaitingByDay,
  isPartlyReceived,
  isShort,
  knowsRemaining,
  needsReason,
  putawayCountOf,
  qtyProblemOf,
  queuedReceiptsFor,
  receivableLinesOf,
  receivedQtyText,
  receivesNothing,
  staysInTransit,
  toDraftLines,
  toReceiptDraft,
  varianceOf,
} from './receipt';

const issue = (goodsIssueId = 500): GoodsIssue => ({
  goodsIssueId,
  goodsIssueNo: `GI-2026-000${String(goodsIssueId)}`,
  issueTypeCode: 'PRODUCTION',
  sourceDocumentTypeCode: 'PICKING_ORDER',
  sourceDocumentId: 300,
  sourceWarehouseId: 5,
  issuedAt: '2026-09-07T09:00:00+09:00',
  statusCode: 'POSTED',
  destinationWarehouse: null,
  leadItem: null,
  itemCount: 1,
  lotCount: 1,
  issueRequestNo: null,
  workOrderNo: null,
});

const line = (overrides: Partial<DraftLine> = {}): DraftLine => ({
  goodsIssueLineId: 1,
  itemId: 100,
  lotId: 1000,
  issuedQty: 500,
  uomId: 9,
  receivedQty: '',
  reasonCode: '',
  ...overrides,
});

describe('수령 수량 표기', () => {
  it('천 단위마다 쉼표를 넣는다', () => {
    expect(receivedQtyText(line({ receivedQty: '5000' }))).toBe('5,000');
    expect(receivedQtyText(line({ receivedQty: '1234.5' }))).toBe('1,234.5');
  });

  it('숫자가 아니거나 비어 있으면 친 글자 그대로 둔다', () => {
    expect(receivedQtyText(line({ receivedQty: '' }))).toBe('');
    expect(receivedQtyText(line({ receivedQty: '12a' }))).toBe('12a');
  });
});

describe('수령 수량 검사', () => {
  it('숫자가 아니면 막는다', () => {
    expect(qtyProblemOf(line({ receivedQty: '열' }))).toBe('notNumber');
  });

  it('음수를 막는다', () => {
    expect(qtyProblemOf(line({ receivedQty: '-1' }))).toBe('negative');
  });

  it('0 은 막지 않는다', () => {
    expect(qtyProblemOf(line({ receivedQty: '0' }))).toBeNull();
  });

  it('출고한 것보다 많이 받을 수 없다', () => {
    expect(qtyProblemOf(line({ receivedQty: '500' }))).toBeNull();
    expect(qtyProblemOf(line({ receivedQty: '501' }))).toBe('overIssued');
  });

  it('안 적은 라인은 문제로 보지 않는다', () => {
    expect(qtyProblemOf(line())).toBeNull();
  });
});

describe('차이와 사유', () => {
  it('모자란 만큼을 차이로 낸다', () => {
    expect(varianceOf(line({ receivedQty: '480' }))).toBe(20);
  });

  it('전량 받으면 차이가 없다', () => {
    expect(varianceOf(line({ receivedQty: '500' }))).toBe(0);
  });

  it('차이가 있는데 사유가 비면 물어야 한다', () => {
    expect(needsReason(line({ receivedQty: '480' }), true)).toBe(true);
  });

  it('사유를 선택하면 더 묻지 않는다', () => {
    expect(needsReason(line({ receivedQty: '480', reasonCode: 'DAMAGED' }), true)).toBe(false);
  });

  it('차이가 없으면 사유를 묻지 않는다', () => {
    expect(needsReason(line({ receivedQty: '500' }), true)).toBe(false);
  });

  it('안 적은 라인에는 사유를 묻지 않는다', () => {
    expect(needsReason(line(), true)).toBe(false);
  });
});

describe('초과 수령은 모자란 것이 아니다', () => {
  it('출고보다 많이 받은 라인은 모자란 라인이 아니다', () => {
    expect(isShort(line({ receivedQty: '501' }))).toBe(false);
  });

  it('출고보다 많이 받은 라인에는 사유를 묻지 않는다', () => {
    expect(needsReason(line({ receivedQty: '501' }), true)).toBe(false);
  });

  it('모자란 라인만 모자란 것으로 본다', () => {
    expect(isShort(line({ receivedQty: '480' }))).toBe(true);
    expect(isShort(line({ receivedQty: '500' }))).toBe(false);
  });
});

describe('선택할 사유가 없을 때', () => {
  it('사유를 요구하지 않는다', () => {
    expect(needsReason(line({ receivedQty: '480' }), false)).toBe(false);
  });

  it('사유 없이 부족 수령을 확정한다', () => {
    const short = [line({ receivedQty: '480' })];

    expect(canConfirm(issue(), short, true, false, 0, false)).toBe(true);
  });

  it('사유가 생기면 다시 요구한다', () => {
    const short = [line({ receivedQty: '480' })];

    expect(canConfirm(issue(), short, true, false, 0, true)).toBe(false);
  });
});

describe('확정 가능 여부', () => {
  const lines = [line({ receivedQty: '500' })];

  it('사번이 없으면 확정할 수 없다', () => {
    expect(canConfirm(issue(), lines, false, false, 0, true)).toBe(false);
  });

  it('출고 전표가 없으면 확정할 수 없다', () => {
    expect(canConfirm(null, lines, true, false, 0, true)).toBe(false);
  });

  it('한 라인도 적지 않으면 확정할 수 없다', () => {
    expect(canConfirm(issue(), [line()], true, false, 0, true)).toBe(false);
  });

  it('여러 라인 중 하나라도 비면 확정할 수 없다', () => {
    const partial = [line({ receivedQty: '500' }), line({ goodsIssueLineId: 2 })];

    expect(canConfirm(issue(), partial, true, false, 0, true)).toBe(false);
  });

  it('못 받은 라인은 0 과 사유로 확정한다', () => {
    const none = [
      line({ receivedQty: '500' }),
      line({ goodsIssueLineId: 2, receivedQty: '0', reasonCode: 'DAMAGED' }),
    ];

    expect(canConfirm(issue(), none, true, false, 0, true)).toBe(true);
  });

  it('라인이 없으면 확정할 수 없다', () => {
    expect(canConfirm(issue(), [], true, false, 0, true)).toBe(false);
  });

  it('수량이 잘못된 라인이 있으면 확정할 수 없다', () => {
    expect(canConfirm(issue(), [line({ receivedQty: '501' })], true, false, 0, true)).toBe(false);
  });

  it('사유 없는 차이가 있으면 확정할 수 없다', () => {
    expect(canConfirm(issue(), [line({ receivedQty: '480' })], true, false, 0, true)).toBe(false);
  });

  it('사유를 선택하면 모자라도 확정한다', () => {
    const short = [line({ receivedQty: '480', reasonCode: 'DAMAGED' })];

    expect(canConfirm(issue(), short, true, false, 0, true)).toBe(true);
  });

  it('전량 받으면 확정한다', () => {
    expect(canConfirm(issue(), lines, true, false, 0, true)).toBe(true);
  });
});

describe('받을 출고 묶음', () => {
  const waiting = (goodsIssueId: number, issuedAt: string) =>
    ({ goodsIssueId, issuedAt }) as Parameters<typeof groupWaitingByDay>[0][number];

  it('오래된 출고 날짜부터 묶고 오늘까지 지난 날수를 센다', () => {
    const groups = groupWaitingByDay(
      [
        waiting(3, '2026-12-25T02:00:00Z'),
        waiting(2, '2026-12-21T09:00:00Z'),
        waiting(1, '2026-12-21T03:00:00Z'),
      ],
      '2026-12-25',
    );

    expect(groups.map((group) => [group.day, group.daysAgo])).toEqual([
      ['2026-12-21', 4],
      ['2026-12-25', 0],
    ]);
    expect(groups[0]?.issues.map((issue) => issue.goodsIssueId)).toEqual([1, 2]);
  });

  it('공장 시각으로 날짜를 가른다', () => {
    const groups = groupWaitingByDay([waiting(1, '2026-12-24T18:30:00Z')], '2026-12-25');

    expect(groups[0]?.day).toBe('2026-12-25');
  });
});

describe('덜 받은 수량이 이동 중으로 남는 출고', () => {
  it('자재 창고에서 생산 창고로 온 출고만 그렇다', () => {
    expect(staysInTransit('MATERIAL', 'PRODUCTION')).toBe(true);
    expect(staysInTransit('MATERIAL', null)).toBe(false);
    expect(staysInTransit('PRODUCTION', 'PRODUCTION')).toBe(false);
  });
});

describe('빈 라인 번호', () => {
  it('수량이 빈 라인의 번호를 화면 순서대로 낸다', () => {
    const lines = [line(), line({ receivedQty: '0' }), line({ receivedQty: ' ' })];

    expect(blankLineNumbers(lines)).toEqual([1, 3]);
  });

  it('모두 적었으면 비어 있다', () => {
    expect(blankLineNumbers([line({ receivedQty: '500' })])).toEqual([]);
  });
});

describe('이미 받은 출고 전표', () => {
  const lines = [line({ receivedQty: '500' })];

  it('서버가 이미 받았다고 하면 확정할 수 없다', () => {
    expect(canConfirm(issue(), lines, true, true, 0, true)).toBe(false);
  });

  it('큐에 이 전표의 입고가 담겨 있으면 확정할 수 없다', () => {
    expect(canConfirm(issue(), lines, true, false, 1, true)).toBe(false);
  });

  it('큐에서 이 전표의 입고만 센다', () => {
    const entries = [
      { body: { goodsIssueId: 500 } },
      { body: { goodsIssueId: 501 } },
      { body: { goodsIssueId: 500 } },
    ];

    expect(queuedReceiptsFor(entries, 500)).toBe(2);
    expect(queuedReceiptsFor(entries, 502)).toBe(0);
  });

  it('본문이 없는 건은 세지 않는다', () => {
    expect(queuedReceiptsFor([{}], 500)).toBe(0);
  });
});

describe('보낼 것', () => {
  const now = new Date('2026-09-07T09:12:00+09:00');

  it('못 받은 라인도 0 으로 빠짐없이 싣는다', () => {
    const draft = toReceiptDraft(
      issue(),
      700,
      42,
      [
        line({ receivedQty: '500' }),
        line({ goodsIssueLineId: 2, lotId: 1001, receivedQty: '0', reasonCode: 'DAMAGED' }),
      ],
      now,
      '900028',
    );

    expect(draft.body).toMatchObject({
      lines: [
        { goodsIssueLineId: 1, receivedQty: 500, varianceReasonCode: null },
        { goodsIssueLineId: 2, receivedQty: 0, varianceReasonCode: 'DAMAGED' },
      ],
    });
  });

  it('작업지시와 도착 위치를 함께 싣는다', () => {
    const draft = toReceiptDraft(issue(), 700, 42, [line({ receivedQty: '500' })], now, '900028');
    const body = draft.body as { workOrderId: number; destinationLocationId: number };

    expect(body.workOrderId).toBe(700);
    expect(body.destinationLocationId).toBe(42);
  });

  it('차이 수량은 싣지 않는다', () => {
    const draft = toReceiptDraft(
      issue(),
      700,
      42,
      [line({ receivedQty: '480', reasonCode: 'DAMAGED' })],
      now,
      '900028',
    );
    const body = draft.body as { lines: Record<string, unknown>[] };

    expect(body.lines[0]).not.toHaveProperty('varianceQty');
    expect(body.lines[0]?.varianceReasonCode).toBe('DAMAGED');
  });

  it('사유가 비면 값을 비워 보낸다', () => {
    const draft = toReceiptDraft(issue(), 700, 42, [line({ receivedQty: '500' })], now, '900028');
    const body = draft.body as { lines: { varianceReasonCode: string | null }[] };

    expect(body.lines[0]?.varianceReasonCode).toBeNull();
  });

  it('업무일자는 공장 날짜로 싣는다', () => {
    const night = new Date('2026-12-12T18:30:00Z');
    const draft = toReceiptDraft(issue(), 700, 42, [line({ receivedQty: '500' })], night, '900028');
    const body = draft.body as { businessDate: string };

    expect(body.businessDate).toBe('2026-12-13');
  });
});

describe('창고 보충 수령(004)', () => {
  it('US2-6 workOrderId 가 null 이면 본문에 싣지 않는다', () => {
    const draft = toReceiptDraft(
      { goodsIssueId: 500, goodsIssueNo: 'GI-1' } as Parameters<typeof toReceiptDraft>[0],
      null,
      42,
      [
        {
          goodsIssueLineId: 1,
          itemId: 100,
          lotId: 1000,
          issuedQty: 30,
          uomId: 9,
          receivedQty: '30',
          reasonCode: '',
        },
      ],
      new Date('2026-11-05T02:00:00Z'),
      '900028',
    );

    expect(draft.body).not.toHaveProperty('workOrderId');
    expect((draft.body as { destinationLocationId: number }).destinationLocationId).toBe(42);
  });

  it('US6-2 확정 응답의 적치 지시 수를 읽고, 없으면 0', () => {
    expect(putawayCountOf({ shopfloorReceipt: { putawayTaskIds: [1, 2, 3] } })).toBe(3);
    expect(putawayCountOf({ shopfloorReceiptId: 900 })).toBe(0);
    expect(putawayCountOf(undefined)).toBe(0);
  });
});

describe('덜 받은 출고의 남은 수량', () => {
  const issueLine = (overrides: Partial<GoodsIssueLine>): GoodsIssueLine => ({
    goodsIssueLineId: 1,
    goodsIssueId: 500,
    lineNo: 1,
    itemId: 100,
    lotId: 1000,
    lotNo: 'FLOT-2026-01000',
    issueQty: 500,
    uomId: 9,
    sourceLocationId: 11,
    ...overrides,
  });
  const partly = [
    issueLine({ receivedQty: 400, remainingQty: 100 }),
    issueLine({ goodsIssueLineId: 2, lotId: 1001, receivedQty: 500, remainingQty: 0 }),
  ];

  it('남은 수량이 있는 라인만 남은 수량으로 채운다', () => {
    expect(toDraftLines(partly)).toEqual([
      expect.objectContaining({ goodsIssueLineId: 1, issuedQty: 100, receivedQty: '100' }),
    ]);
    expect(receivableLinesOf(partly).map((each) => each.goodsIssueLineId)).toEqual([1]);
    expect(isPartlyReceived(partly)).toBe(true);
    expect(knowsRemaining(partly)).toBe(true);
  });

  it('남은 수량을 알려 주지 않는 서버의 라인은 출고 수량으로 채운다', () => {
    const plain = [issueLine({})];

    expect(knowsRemaining(plain)).toBe(false);
    expect(isPartlyReceived(plain)).toBe(false);
    expect(toDraftLines(plain)).toEqual([
      expect.objectContaining({ issuedQty: 500, receivedQty: '500' }),
    ]);
  });

  it('나머지를 받을 때 받은 수량이 모두 0 이면 확정할 수 없다', () => {
    const nothing = [line({ issuedQty: 100, receivedQty: '0', reasonCode: 'LOST' })];
    const some = [line({ issuedQty: 100, receivedQty: '40', reasonCode: 'LOST' })];

    expect(receivesNothing(nothing)).toBe(true);
    expect(canConfirm(issue(), nothing, true, false, 0, true, true)).toBe(false);
    expect(canConfirm(issue(), nothing, true, false, 0, true)).toBe(true);
    expect(canConfirm(issue(), some, true, false, 0, true, true)).toBe(true);
  });
});
