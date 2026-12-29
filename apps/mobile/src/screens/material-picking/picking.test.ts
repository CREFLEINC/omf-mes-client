import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  SOURCE_DOCUMENT_TYPE,
  autoFillOf,
  emptyFillReasonOf,
  isBagAlreadyPicked,
  itemPickedTotalOf,
  unissuedQtyAt,
  scanTargetOf,
  matchesScannedItem,
  bagSplitOf,
  packageNotesOf,
  pickedQtyOf,
  queuedPicksOf,
  queuedQtyOf,
  canConfirmIssue,
  canPick,
  hasIssuedAllPicked,
  isOutOfSequence,
  isOfOrder,
  issuableQtyOf,
  issuedTotalsOf,
  isScannedLotOf,
  lineProblemOf,
  qtyProblemOf,
  queuedIssueCountOf,
  remainingQtyOf,
  bundleLabelCountOf,
  toIssueDraft,
  toPickDraft,
  pickQtyText,
  unpickedLineCount,
  type PickingLine,
  type PickingOrder,
} from './picking';

import { issuedQtyByLine } from './issued-record';

const LOT_NO = '0001234500000012002607310001230007';

const line = (overrides: Partial<PickingLine> = {}): PickingLine =>
  ({
    pickingLineId: 41,
    pickingOrderId: 7,
    lineNo: 1,
    itemId: 31,
    lotId: 4,
    locationId: 21,
    plannedQty: 200,
    pickedQty: 0,
    uomId: 9,
    statusCode: 'ASSIGNED',
    held: false,
    itemCode: 'ABC-123',
    itemName: '하우징 커버 A',
    lotNo: LOT_NO,
    locationCode: 'A-01-03',
    pickSequenceRank: 1,
    ...overrides,
  }) as PickingLine;

const order = (overrides: Partial<PickingOrder> = {}): PickingOrder =>
  ({
    pickingOrderId: 7,
    pickingOrderNo: 'PK-2026-000077',
    pickingTypeCode: 'PRODUCTION',
    sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
    sourceDocumentId: 3,
    warehouseId: 11,
    statusCode: 'REGISTERED',
    ...overrides,
  }) as PickingOrder;

describe('피킹할 수 있는 라인인가', () => {
  it('아직 안 집었으면 피킹할 수 있다', () => {
    expect(lineProblemOf(line())).toBeNull();
  });

  it('서버가 보류로 표시했으면 막는다', () => {
    expect(lineProblemOf(line({ held: true }))).toBe('held');
  });

  it('계획만큼 다 집었으면 더 피킹하지 않는다', () => {
    expect(lineProblemOf(line({ pickedQty: 200 }))).toBe('done');
  });

  it('남은 요청은 계획에서 피킹한 만큼을 뺀 것이다', () => {
    expect(remainingQtyOf(line({ pickedQty: 80 }))).toBe(120);
  });
});

describe('스캔한 LOT', () => {
  it('라인의 LOT 과 같아야 한다', () => {
    expect(isScannedLotOf(line(), LOT_NO)).toBe(true);
    expect(isScannedLotOf(line(), '0001234500000012002607310001230008')).toBe(false);
  });
});

describe('선출 순서', () => {
  it('같은 품목에 앞선 순위가 남아 있으면 어긋난 것이다', () => {
    const second = line({ pickingLineId: 42, pickSequenceRank: 2 });
    const first = line({ pickingLineId: 41, pickSequenceRank: 1 });

    expect(isOutOfSequence(second, [first, second])).toBe(true);
    expect(isOutOfSequence(first, [first, second])).toBe(false);
  });

  it('앞선 것을 이미 집었으면 어긋나지 않는다', () => {
    const second = line({ pickingLineId: 42, pickSequenceRank: 2 });
    const first = line({ pickingLineId: 41, pickSequenceRank: 1, pickedQty: 200 });

    expect(isOutOfSequence(second, [first, second])).toBe(false);
  });

  it('순위가 없으면 판정하지 않는다', () => {
    expect(isOutOfSequence(line({ pickSequenceRank: null }), [line()])).toBe(false);
  });
});

describe('출고 수량', () => {
  it('숫자가 아니면 막는다', () => {
    expect(qtyProblemOf('', line())).toBe('notNumber');
    expect(qtyProblemOf('스물', line())).toBe('notNumber');
  });

  it('0 이하를 막는다', () => {
    expect(qtyProblemOf('0', line())).toBe('notPositive');
  });

  it('남은 요청을 넘지 못한다', () => {
    expect(qtyProblemOf('200', line())).toBeNull();
    expect(qtyProblemOf('201', line())).toBe('overPlanned');
  });

  it('이미 피킹한 만큼은 남은 요청에서 빠진다', () => {
    const half = line({ pickedQty: 150 });

    expect(qtyProblemOf('50', half)).toBeNull();
    expect(qtyProblemOf('51', half)).toBe('overPlanned');
  });
});

describe('피킹 가능 여부', () => {
  it('사번이 없으면 피킹할 수 없다', () => {
    expect(canPick(line(), LOT_NO, '100', false)).toBe(false);
  });

  it('스캔 전에는 피킹할 수 없다', () => {
    expect(canPick(line(), null, '100', true)).toBe(false);
  });

  it('보류 라인은 피킹할 수 없다', () => {
    expect(canPick(line({ held: true }), LOT_NO, '100', true)).toBe(false);
  });

  it('다른 LOT 을 스캔하면 피킹할 수 없다', () => {
    expect(canPick(line(), '0001234500000012002607310001230009', '100', true)).toBe(false);
  });

  it('다 갖추면 집는다', () => {
    expect(canPick(line(), LOT_NO, '200', true)).toBe(true);
  });
});

describe('출고 확정 가능 여부', () => {
  it('한 건이라도 집었으면 확정한다', () => {
    expect(
      canConfirmIssue(order(), [line({ pickedQty: 50 }), line({ pickingLineId: 42 })], true),
    ).toBe(true);
  });

  it('아무것도 안 집었으면 확정할 수 없다', () => {
    expect(canConfirmIssue(order(), [line(), line({ pickingLineId: 42 })], true)).toBe(false);
  });

  it('사번이 없으면 확정할 수 없다', () => {
    expect(canConfirmIssue(order(), [line({ pickedQty: 50 })], false)).toBe(false);
  });

  it('이미 전기된 지시로는 확정할 수 없다', () => {
    expect(canConfirmIssue(order({ statusCode: 'POSTED' }), [line({ pickedQty: 50 })], true)).toBe(
      false,
    );
  });

  it('취소 요청과 취소 완료도 확정할 수 없다', () => {
    expect(
      canConfirmIssue(order({ statusCode: 'CANCEL_REQUESTED' }), [line({ pickedQty: 50 })], true),
    ).toBe(false);
    expect(
      canConfirmIssue(order({ statusCode: 'CANCELLED' }), [line({ pickedQty: 50 })], true),
    ).toBe(false);
  });

  it('지시를 못 받았으면 확정할 수 없다', () => {
    expect(canConfirmIssue(null, [line({ pickedQty: 50 })], true)).toBe(false);
  });
});

describe('보낼 것', () => {
  const now = new Date('2026-09-02T10:00:00+09:00');

  it('피킹은 그 라인을 가리키고 LOT 을 함께 싣는다', () => {
    const draft = toPickDraft(order(), line(), '120', 'batch-1', now, '100027');

    expect(draft.path).toBe('/logistics/picking-orders/7/lines/41:pick');
    expect(draft.body).toEqual({
      pickedQty: 120,
      expectedPickedQty: 0,
      lotId: 4,
      businessDate: '2026-09-02',
      occurredAt: now.toISOString(),
    });
  });

  it('출고에는 피킹한 라인만 싣는다', () => {
    const picked = line({ pickedQty: 120 });
    const untouched = line({ pickingLineId: 42, pickedQty: 0 });
    const draft = toIssueDraft(
      order(),
      [picked, untouched],
      [],
      'PRODUCTION',
      'batch-1',
      now,
      '100027',
    );
    const body = draft.body as { lines: { pickingLineId: number; issueQty: number }[] };

    expect(body.lines).toEqual([
      { pickingLineId: 41, itemId: 31, lotId: 4, issueQty: 120, uomId: 9, sourceLocationId: 21 },
    ]);
  });

  it('등록과 전기를 한 요청으로 보낸다', () => {
    const draft = toIssueDraft(
      order(),
      [line({ pickedQty: 1 })],
      [],
      'PRODUCTION',
      'b',
      now,
      '100027',
    );
    const body = draft.body as { postImmediately: boolean };

    expect(body.postImmediately).toBe(true);
  });

  it('묶음 출고만 bundled 를 싣고 나머지 요청은 같다', () => {
    const bodyOf = (bundled?: boolean) =>
      toIssueDraft(
        order(),
        [line({ pickedQty: 1 })],
        [],
        'PRODUCTION',
        'b',
        now,
        '100027',
        new Map(),
        bundled,
      ).body as Record<string, unknown>;

    expect(bodyOf()).not.toHaveProperty('bundled');
    expect(bodyOf(true)).toEqual({ ...bodyOf(), bundled: true });
  });

  it('묶음 라벨은 품목과 단위마다 한 장이다', () => {
    expect(
      bundleLabelCountOf([
        { itemId: 31, uomId: 9 },
        { itemId: 31, uomId: 9 },
        { itemId: 31, uomId: 10 },
        { itemId: 32, uomId: 9 },
      ]),
    ).toBe(3);
  });

  it('원천 문서로 피킹 지시를 가리킨다', () => {
    const draft = toIssueDraft(
      order(),
      [line({ pickedQty: 1 })],
      [],
      'PRODUCTION',
      'b',
      now,
      '100027',
    );
    const body = draft.body as { sourceDocumentTypeCode: string; sourceDocumentId: number };

    expect(body.sourceDocumentTypeCode).toBe(SOURCE_DOCUMENT_TYPE);
    expect(body.sourceDocumentId).toBe(7);
  });

  it('도착지를 비운다', () => {
    const draft = toIssueDraft(
      order(),
      [line({ pickedQty: 1 })],
      [],
      'PRODUCTION',
      'b',
      now,
      '100027',
    );

    expect(draft.body).not.toHaveProperty('destinationId');
  });
});

describe('G2 H3 같은 라인을 두 번 피킹 — 본문은 누적(서버가 대체한다 · Q23)', () => {
  it('봉지 3(300) 뒤 EA 50 을 담으면 두 번째 본문은 350, 화면 셈도 350', () => {
    const now = new Date('2026-11-12T10:00:00+07:00');
    const first = toPickDraft(order(), line(), '300', 'b', now, '100027', 0);
    const queued = queuedPicksOf([{ path: first.path, body: first.body }], 7);
    const second = toPickDraft(
      order(),
      line(),
      '50',
      'b',
      now,
      '100027',
      pickedQtyOf(line(), queued),
    );
    const both = queuedPicksOf(
      [
        { path: first.path, body: first.body },
        { path: second.path, body: second.body },
      ],
      7,
    );

    expect(first.body).toMatchObject({ pickedQty: 300 });
    expect(second.body).toMatchObject({ pickedQty: 350 });
    expect(pickedQtyOf(line(), both)).toBe(350);
  });
});

describe('담긴 피킹', () => {
  const entry = (pickingOrderId: number, pickingLineId: number, pickedQty: number) => ({
    path: `/logistics/picking-orders/${String(pickingOrderId)}/lines/${String(pickingLineId)}:pick`,
    body: { pickedQty },
  });

  it('이 지시의 것만 골라 낸다', () => {
    const picks = queuedPicksOf([entry(7, 41, 50), entry(9, 99, 30)], 7);

    expect(picks).toEqual([{ pickingLineId: 41, pickedQty: 50 }]);
  });

  it('같은 라인에 여러 번 담겼으면 마지막 누적을 쓴다', () => {
    expect(queuedQtyOf(line(), queuedPicksOf([entry(7, 41, 50), entry(7, 41, 80)], 7))).toBe(80);
  });

  it('피킹이 아닌 큐 항목은 세지 않는다', () => {
    expect(queuedPicksOf([{ path: '/logistics/goods-issues', body: {} }], 7)).toEqual([]);
  });

  it('담아 둔 누적이 있으면 서버가 아는 양 대신 그것(G2 H3)', () => {
    const picks = queuedPicksOf([entry(7, 41, 80)], 7);

    expect(pickedQtyOf(line({ pickedQty: 30 }), picks)).toBe(80);
    expect(remainingQtyOf(line({ pickedQty: 30 }), picks)).toBe(120);
  });

  it('담아 둔 것까지 계획을 채웠으면 더 피킹하지 않는다', () => {
    const picks = queuedPicksOf([entry(7, 41, 200)], 7);

    expect(lineProblemOf(line(), picks)).toBe('done');
    expect(canPick(line(), LOT_NO, '1', true, picks)).toBe(false);
  });

  it('담아 둔 것만 있어도 출고를 확정할 수 있다', () => {
    const picks = queuedPicksOf([entry(7, 41, 50)], 7);

    expect(canConfirmIssue(order(), [line()], true)).toBe(false);
    expect(canConfirmIssue(order(), [line()], true, picks)).toBe(true);
  });

  it('출고에 담아 둔 누적을 싣는다', () => {
    const picks = queuedPicksOf([entry(7, 41, 80)], 7);
    const draft = toIssueDraft(
      order(),
      [line({ pickedQty: 30 })],
      picks,
      'PRODUCTION',
      'b',
      new Date('2026-09-02T10:00:00+09:00'),
      '100027',
    );
    const body = draft.body as { lines: { issueQty: number }[] };

    expect(body.lines[0]?.issueQty).toBe(80);
  });
});

describe('담긴 출고', () => {
  const issue = (pickingOrderId: number) => ({
    path: '/logistics/goods-issues',
    body: { sourceDocumentTypeCode: SOURCE_DOCUMENT_TYPE, sourceDocumentId: pickingOrderId },
  });

  const pick = {
    path: '/logistics/picking-orders/7/lines/41:pick',
    body: { pickedQty: 50 },
  };

  it('이 지시의 것만 센다', () => {
    expect(queuedIssueCountOf([issue(7), issue(9)], 7)).toBe(1);
  });

  it('원천 유형이 다르면 이 화면의 출고가 아니다', () => {
    const other = {
      path: '/logistics/goods-issues',
      body: { sourceDocumentTypeCode: 'SHIPMENT_REQUEST', sourceDocumentId: 7 },
    };

    expect(queuedIssueCountOf([other], 7)).toBe(0);
  });

  it('피킹은 출고로 세지 않는다', () => {
    expect(queuedIssueCountOf([pick], 7)).toBe(0);
  });

  it('이 지시에서 나온 건은 피킹도 출고도 가려낸다', () => {
    expect(isOfOrder(pick, 7)).toBe(true);
    expect(isOfOrder(pick, 9)).toBe(false);
    expect(isOfOrder(issue(7), 7)).toBe(true);
    expect(isOfOrder(issue(9), 7)).toBe(false);
  });
});

describe('이미 내보낸 양', () => {
  const now = new Date('2026-09-02T10:00:00+09:00');

  it('남은 것은 피킹한 것에서 내보낸 것을 뺀 만큼이다', () => {
    const each = line({ pickedQty: 120 });

    expect(issuableQtyOf(each, [], new Map([[41, 50]]))).toBe(70);
    expect(issuableQtyOf(each, [], new Map([[41, 120]]))).toBe(0);
  });

  it('내보낼 것이 남지 않으면 확정할 수 없다', () => {
    const lines = [line({ pickedQty: 120 })];

    expect(canConfirmIssue(order(), lines, true, [], 0, new Map([[41, 120]]))).toBe(false);
    expect(canConfirmIssue(order(), lines, true, [], 0, new Map([[41, 50]]))).toBe(true);
  });

  it('출고에는 아직 내보내지 않은 만큼만 싣는다', () => {
    const draft = toIssueDraft(
      order(),
      [line({ pickedQty: 120 })],
      [],
      'PRODUCTION',
      'b',
      now,
      '100027',
      new Map([[41, 50]]),
    );
    const body = draft.body as { lines: { issueQty: number }[] };

    expect(body.lines[0]?.issueQty).toBe(70);
  });

  it('다 내보낸 라인은 출고에 싣지 않는다', () => {
    const draft = toIssueDraft(
      order(),
      [line({ pickedQty: 120 })],
      [],
      'PRODUCTION',
      'b',
      now,
      '100027',
      new Map([[41, 120]]),
    );
    const body = draft.body as { lines: unknown[] };

    expect(body.lines).toEqual([]);
  });
});

describe('부분 출고 뒤의 안내 판정', () => {
  const partlyIssued = line({ pickingLineId: 41, plannedQty: 600, pickedQty: 10 });
  const issuedTen = new Map([[41, 10]]);

  it('집어 둔 것을 다 내보낸 상태를 알아본다', () => {
    expect(hasIssuedAllPicked([partlyIssued], issuedTen)).toBe(true);
  });

  it('서버가 출고 0 을 실어 줘도 아직 피킹 전이면 다 내보냈다고 하지 않는다', () => {
    const fresh = line({ pickingLineId: 41, plannedQty: 75, pickedQty: 0 });

    expect(hasIssuedAllPicked([fresh], new Map([[41, 0]]))).toBe(false);
  });

  it('⛔ 그것을 「지시가 끝났다」로 세지 않는다 — 덜 피킹한 라인이 남아 있다', () => {
    expect(unpickedLineCount([partlyIssued])).toBe(1);
  });

  it('계획까지 다 집어 내보냈으면 남은 라인이 없다', () => {
    const done = line({ pickingLineId: 41, plannedQty: 600, pickedQty: 600 });

    expect(hasIssuedAllPicked([done], new Map([[41, 600]]))).toBe(true);
    expect(unpickedLineCount([done])).toBe(0);
  });

  it('내보낸 적이 없으면 안내 자체가 서지 않는다', () => {
    expect(hasIssuedAllPicked([partlyIssued], new Map())).toBe(false);
  });

  it('서버가 줄마다 출고 합계 0 을 내려 줘도 내보낸 적이 없으면 안내하지 않는다', () => {
    const untouched = line({ pickingLineId: 41, plannedQty: 600, pickedQty: 0, issuedQty: 0 });
    const other = line({ pickingLineId: 42, plannedQty: 300, pickedQty: 0, issuedQty: 0 });

    expect(
      hasIssuedAllPicked(
        [untouched, other],
        new Map([
          [41, 0],
          [42, 0],
        ]),
      ),
    ).toBe(false);
  });

  it('담아 둔 것이 있으면 아직 다 내보낸 것이 아니다', () => {
    expect(
      hasIssuedAllPicked([partlyIssued], issuedTen, [{ pickingLineId: 41, pickedQty: 20 }]),
    ).toBe(false);
  });

  it('덜 피킹한 라인만 센다 — 라인마다 단위가 달라 수량 합계는 세지 않는다', () => {
    const lines = [
      line({ pickingLineId: 41, plannedQty: 600, pickedQty: 10 }),
      line({ pickingLineId: 42, plannedQty: 1000, pickedQty: 1000 }),
      line({ pickingLineId: 43, plannedQty: 600, pickedQty: 0 }),
    ];

    expect(unpickedLineCount(lines)).toBe(2);
  });
});

describe('패키징으로 넣은 피킹의 보내는 값(005 US6)', () => {
  const BAG = { unitName: '봉지', qtyPerPackage: 100 };
  const now = new Date('2026-11-12T09:00:00+09:00');

  it('SC-007 보내는 값 = 패키징 수 × 패키징당 수량 — 봉지 3 이면 본문 300', () => {
    const sent = pickQtyText('3', 'package', BAG);
    const draft = toPickDraft(order(), line({ plannedQty: 400 }), sent, 'batch-1', now, '100027');

    expect(sent).toBe('300');
    expect((draft.body as { pickedQty: number }).pickedQty).toBe(300);
  });

  it('US6-2 기본 단위로 넣으면 넣은 값 그대로 — EA 50 이면 본문 50', () => {
    expect(pickQtyText('50', 'base', BAG)).toBe('50');
  });

  it('US6-3 패키징이 없는 LOT 은 입력 단위와 무관하게 넣은 값 그대로', () => {
    expect(pickQtyText('20', 'package', null)).toBe('20');
  });

  it('US6-1 봉지 3 은 남은 요청 400 안에 든다 — 환산한 값으로 막힘을 판정한다', () => {
    const sent = pickQtyText('3', 'package', BAG);

    expect(qtyProblemOf(sent, line({ plannedQty: 400 }))).toBeNull();
    expect(qtyProblemOf(pickQtyText('5', 'package', BAG), line({ plannedQty: 400 }))).toBe(
      'overPlanned',
    );
  });
});

describe('소포장 안내', () => {
  const format = (qty: number) => String(qty);

  it('출고 때 나뉠 모양 — 소포장 조각 수와 나머지(조각을 하나씩 만들지 않는다)', () => {
    expect(bagSplitOf(250, 100)).toEqual({ count: 2, rest: 50 });
    expect(bagSplitOf(300, 100)).toEqual({ count: 3, rest: null });
    expect(bagSplitOf(1.3, 0.5)).toEqual({ count: 2, rest: 0.3 });
    expect(bagSplitOf(10000, 0.001)).toEqual({ count: 10000000, rest: null });
  });

  it('요청 때 소포장 단위로 맞춘 줄이면 필요 수량을 알린다', () => {
    expect(
      packageNotesOf({ plannedQty: 300, requiredQty: 250, packageQty: 100 }, null, 'EA', format),
    ).toEqual([messages.packageFit.picking('100', '250', 'EA')]);
  });

  it('대차로 나르는 자재는 대차 대수를 알리고, 올린 줄이면 필요 수량도 알린다', () => {
    const line = { plannedQty: 336, requiredQty: null, packageQty: null, cartLoadQty: 24 };
    expect(packageNotesOf(line, null, 'EA', format)).toEqual(['대차 24 EA씩 14대']);
    expect(packageNotesOf({ ...line, requiredQty: 321 }, null, 'EA', format)).toEqual([
      '대차 24 EA씩 14대(필요 321 EA)',
    ]);
    expect(packageNotesOf({ ...line, plannedQty: 330 }, null, 'EA', format)).toEqual([
      '대차 24 EA씩 13대 + 18 EA',
    ]);
  });

  it('스캔한 LOT 봉지가 요청 때 크기와 다르면 나뉘는 모양을 알린다', () => {
    expect(
      packageNotesOf({ plannedQty: 300, requiredQty: 250, packageQty: 100 }, 120, 'EA', format),
    ).toEqual([
      messages.packageFit.picking('100', '250', 'EA'),
      messages.packageFit.lotBagDiffers('120', 2, '60', 'EA'),
    ]);
  });

  it('계획이 LOT 봉지 하나에 못 미치면 나뉘는 모양 안내가 없다', () => {
    expect(
      packageNotesOf({ plannedQty: 50, requiredQty: 40, packageQty: 100 }, 120, 'EA', format),
    ).toEqual([messages.packageFit.picking('100', '40', 'EA')]);
  });

  it('맞추지 않은 줄이나 같은 봉지면 안내가 없다', () => {
    expect(
      packageNotesOf({ plannedQty: 300, requiredQty: null, packageQty: null }, 120, 'EA', format),
    ).toEqual([]);
    expect(
      packageNotesOf({ plannedQty: 300, requiredQty: 300, packageQty: 100 }, 100, 'EA', format),
    ).toHaveLength(1);
  });
});

// 동일 스냅샷에서 만드는 요청과 서버 기출고량 도입 전후의 차이를 검증한다.
describe('다중 PDA 출고 위험 재현', () => {
  const now = new Date('2026-12-19T01:00:00Z');

  it('같은 초기 라인을 본 두 PDA는 각자의 누적값과 동일한 계산 기준을 전송한다', () => {
    const initial = line();
    const a = toPickDraft(order(), initial, '30', 'a', now, '100001', 0);
    const b = toPickDraft(order(), initial, '20', 'b', now, '100002', 0);

    expect(a.body).toMatchObject({ pickedQty: 30, expectedPickedQty: 0 });
    expect(b.body).toMatchObject({ pickedQty: 20, expectedPickedQty: 0 });
    expect(a.path).toBe(b.path);
    expect(a.idempotencyKey).not.toBe(b.idempotencyKey);
    // 서버는 expectedPickedQty를 잠금 안에서 대조해 뒤 요청을 거절한다.
    expect((b.body as { pickedQty: number }).pickedQty).toBeLessThan(
      (a.body as { pickedQty: number }).pickedQty,
    );
  });

  it('서버 기출고량 없는 이전 API는 기기 로컬 이력에 따라 요청 수량이 달라진다', () => {
    const picked = line({ pickedQty: 50 });
    const localA = issuedQtyByLine(
      [
        {
          idempotencyKey: 'previous',
          pickingOrderId: 7,
          lines: [
            {
              pickingLineId: 41,
              itemId: 31,
              lotId: 4,
              sourceLocationId: 21,
              uomId: 9,
              issueQty: 30,
            },
          ],
        },
      ],
      7,
      () => false,
    );
    const localB = issuedQtyByLine([], 7, () => false);
    const a = toIssueDraft(order(), [picked], [], 'PRODUCTION', 'a', now, '100001', localA);
    const b = toIssueDraft(order(), [picked], [], 'PRODUCTION', 'b', now, '100002', localB);

    expect(a.body).toMatchObject({ lines: [{ issueQty: 20 }] });
    expect(b.body).toMatchObject({ lines: [{ issueQty: 50 }] });
  });

  it('동일 스냅샷에서 동시 확정하면 별도 키로 동일한 출고 수량을 요청한다', () => {
    const picked = line({ pickedQty: 30 });
    const a = toIssueDraft(order(), [picked], [], 'PRODUCTION', 'a', now, '100001');
    const b = toIssueDraft(order(), [picked], [], 'PRODUCTION', 'b', now, '100002');

    expect(a.body).toEqual(b.body);
    expect(a.idempotencyKey).not.toBe(b.idempotencyKey);
  });
});

describe('서버 기출고량으로 PDA 간 이어서 출고', () => {
  it('로컬 이력이 없어도 서버의 기출고를 차감한다', () => {
    const picked = line({ pickedQty: 50, issuedQty: 30 });
    const totals = issuedTotalsOf([picked], new Map(), [], 7);
    expect(issuableQtyOf(picked, [], totals)).toBe(20);
  });
  it('서버 반영 수량과 로컬 이력을 중복 차감하지 않고 전송 대기분만 더한다', () => {
    const picked = line({ pickedQty: 70, issuedQty: 30 });
    const pending = toIssueDraft(
      order(),
      [picked],
      [],
      'PRODUCTION',
      'a',
      new Date(),
      '100001',
      new Map([[41, 50]]),
    );
    const totals = issuedTotalsOf([picked], new Map([[41, 50]]), [pending], 7);
    expect(totals.get(41)).toBe(50);
    expect(issuableQtyOf(picked, [], totals)).toBe(20);
  });
});

describe('resolved alternative LOT', () => {
  const target = { lotId: 99, lotNo: 'B', itemId: line().itemId, uomId: line().uomId };
  it('sends scanned LOT with cumulative quantity and persists the split barrier', () => {
    const draft = toPickDraft(
      order(),
      line({ pickedQty: 4 }),
      '3',
      'batch',
      new Date(),
      'worker',
      4,
      target,
    );
    expect(draft.body).toMatchObject({ lotId: 99, pickedQty: 7, expectedPickedQty: 4 });
    expect(draft.requiresLineResolution).toBe(true);
  });
  it('rejects different items and units', () => {
    expect(matchesScannedItem(line(), { ...target, itemId: -1 })).toBe(false);
    expect(matchesScannedItem(line(), { ...target, uomId: -1 })).toBe(false);
  });
  it('does not choose arbitrarily among multiple eligible lines', () => {
    const lot = target as Parameters<typeof scanTargetOf>[1];
    expect(scanTargetOf([line(), line({ pickingLineId: 42 })], lot, null)?.pickingLineId).toBe(41);
    expect(scanTargetOf([line(), line({ pickingLineId: 42 })], lot, 42)?.pickingLineId).toBe(42);
  });
});

describe('같은 품목이 여러 LOT 줄로 나뉘었을 때 스캔한 LOT 의 줄', () => {
  const scannedLot = (lotId: number) =>
    ({ lotId, itemId: 31, uomId: 9 }) as Parameters<typeof scanTargetOf>[1];
  const lineA = line({ pickingLineId: 41, lotId: 4 });
  const lineB = line({ pickingLineId: 42, lotId: 5 });

  it('품목을 눌러 A 줄이 잡혀 있어도 B LOT 을 찍으면 B 줄로 간다', () => {
    expect(scanTargetOf([lineA, lineB], scannedLot(5), 41)?.pickingLineId).toBe(42);
  });

  it('지정되지 않은 LOT 은 아직 피킹할 수 있는 첫 줄로 간다', () => {
    expect(scanTargetOf([lineA, lineB], scannedLot(6), null)?.pickingLineId).toBe(41);
    expect(
      scanTargetOf([line({ ...lineA, held: true }), lineB], scannedLot(6), null)?.pickingLineId,
    ).toBe(42);
    expect(
      scanTargetOf([lineA, lineB], scannedLot(6), null, [{ pickingLineId: 41, pickedQty: 200 }])
        ?.pickingLineId,
    ).toBe(42);
  });

  it('보류된 LOT 을 찍으면 다른 줄로 돌리지 않는다', () => {
    expect(
      scanTargetOf([line({ ...lineA, held: true }), lineB], scannedLot(4), null)?.pickingLineId,
    ).toBe(41);
  });
});

it('subtracts unissued picks only at the resolved stock location', () => {
  const lines = [
    line({ lotId: 5, locationId: 21, pickedQty: 4 }),
    line({ pickingLineId: 42, lotId: 5, locationId: 22, pickedQty: 8 }),
  ];
  expect(unissuedQtyAt(lines, 5, 21, [], new Map())).toBe(4);
  expect(unissuedQtyAt(lines, 5, 22, [], new Map([[42, 3]]))).toBe(5);
});

it('소포장으로 나뉜 양은 원래 LOT 재고에서 이미 빠졌으므로 다시 빼지 않는다', () => {
  const lot = {
    lotNo: 'BOX',
    issuedQty: 0,
    locationId: 21,
    locationCode: 'A-01-03',
    locationAliasName: null,
  };
  const splitFromLot = { lotId: 5, lotNo: 'BOX' };
  const mixed = line({
    lotId: 5,
    locationId: 21,
    pickedQty: 80,
    pickedLots: [
      { ...lot, lotId: 5, qty: 30, splitFromLot: null },
      { ...lot, lotId: 101, qty: 25, splitFromLot },
      { ...lot, lotId: 102, qty: 25, issuedQty: 25, splitFromLot },
    ],
  });
  expect(unissuedQtyAt([mixed], 5, 21, [], new Map([[mixed.pickingLineId, 25]]))).toBe(30);
});

it('does not attribute an unresolved split quantity to its source LOT', () => {
  const draft = toPickDraft(
    order(),
    line({ pickedQty: 4 }),
    '3',
    'batch',
    new Date(),
    'worker',
    4,
    { lotId: 99, lotNo: 'B' },
  );
  expect(queuedPicksOf([draft], order().pickingOrderId)).toEqual([]);
});

describe('봉지 연속 스캔 규칙', () => {
  const BAG = { unitName: '봉지', qtyPerPackage: 100 };

  it('자동 입력은 봉지 재고와 남은 요청 중 작은 값이다', () => {
    expect(autoFillOf(100, 30, null)).toEqual({ qty: '30', entryUnit: 'base' });
    expect(autoFillOf(100, 400, null)).toEqual({ qty: '100', entryUnit: 'base' });
  });

  it('포장 단위로 나누어떨어지면 봉지 수로, 아니면 낱개로 채운다', () => {
    expect(autoFillOf(1000, 400, BAG)).toEqual({ qty: '4', entryUnit: 'package' });
    expect(autoFillOf(1000, 250, BAG)).toEqual({ qty: '250', entryUnit: 'base' });
  });

  it('채우지 못한 이유 — 재고가 없으면 noStock, 남은 요청이 없으면 lineDone 이다', () => {
    expect(emptyFillReasonOf(0, 400)).toBe('noStock');
    expect(emptyFillReasonOf(-5, 400)).toBe('noStock');
    expect(emptyFillReasonOf(0, 0)).toBe('noStock');
    expect(emptyFillReasonOf(980, 0)).toBe('lineDone');
    expect(emptyFillReasonOf(1000, 400)).toBeNull();
    expect(emptyFillReasonOf(null, 400)).toBeNull();
  });

  it('재고를 모르거나 채울 양이 없으면 채우지 않는다', () => {
    expect(autoFillOf(null, 30, null)).toBeNull();
    expect(autoFillOf(0, 30, null)).toBeNull();
    expect(autoFillOf(50, 0, null)).toBeNull();
  });

  it('이번에 찍어 저장한 봉지만 이미 찍은 봉지로 본다', () => {
    const bags = [{ lotNo: 'LOT-B', itemId: 31, qtyText: '100 EA' }];
    expect(isBagAlreadyPicked('LOT-B', bags)).toBe(true);
    expect(isBagAlreadyPicked('LOT-A', bags)).toBe(false);
    expect(isBagAlreadyPicked('LOT-A', [])).toBe(false);
  });

  it('품목 총 피킹은 분할된 줄까지 더한다', () => {
    expect(
      itemPickedTotalOf(
        [
          line({ itemId: 31, pickedQty: 4 }),
          line({ pickingLineId: 42, itemId: 31, pickedQty: 3 }),
          line({ pickingLineId: 43, itemId: 99, pickedQty: 9 }),
        ],
        31,
      ),
    ).toBe(7);
  });
});
