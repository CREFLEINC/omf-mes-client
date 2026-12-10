import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  SOURCE_DOCUMENT_TYPE,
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
  isScannedLotOf,
  lineProblemOf,
  qtyProblemOf,
  queuedIssueCountOf,
  remainingQtyOf,
  toIssueDraft,
  toPickDraft,
  pickQtyText,
  unpickedLineCount,
  type PickingLine,
  type PickingOrder,
} from './picking';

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

  /* 보류는 서버가 표시해 내려준다. 화면이 따로 재면 오프라인에서 판단이 갈린다. */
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
  /* 라인이 가리키는 번호를 응답이 함께 준다. 되짚어 부르지 않는다. */
  it('라인의 LOT 과 같아야 한다', () => {
    expect(isScannedLotOf(line(), LOT_NO)).toBe(true);
    expect(isScannedLotOf(line(), '0001234500000012002607310001230008')).toBe(false);
  });
});

describe('선출 순서', () => {
  /* 서버가 매긴 순위다. 화면이 다시 계산하지 않는다. */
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

  /* 정렬 근거가 없으면 비어 온다 — 1순위가 아니다. */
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

  /* 계획과 다른 LOT 을 집으면 서버도 막는다. 눌러 보고 알게 두지 않는다. */
  it('다른 LOT 을 스캔하면 피킹할 수 없다', () => {
    expect(canPick(line(), '0001234500000012002607310001230009', '100', true)).toBe(false);
  });

  it('다 갖추면 집는다', () => {
    expect(canPick(line(), LOT_NO, '200', true)).toBe(true);
  });
});

describe('출고 확정 가능 여부', () => {
  /* 모자라면 부분 출고로 두고 부족분을 남긴다. */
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

  /*
   * 라인의 집은 양이 출고 뒤에도 그대로 내려와, 전기된 지시를 다시 열면 같은 수량이 한 번 더
   * 나간다. 단말이 기억하는 것으로는 재시작을 넘지 못한다.
   */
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
      lotId: 4,
      businessDate: '2026-09-02',
      occurredAt: now.toISOString(),
    });
  });

  /* 집은 만큼만 나간다. 안 집은 라인은 부족분으로 남는다. */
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

  /* 둘로 나누면 오프라인 큐에 중간 상태가 남는다. */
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

  /* 그 위치를 받을 경로가 이 화면에 없다. 지어낸 값을 실으면 엉뚱한 자리로 기록된다. */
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

/*
 * 큐에 담긴 건은 서버 응답에 없다. 그 만큼을 셈에 넣지 않으면 화면이 안 집은 것으로 보여
 * 같은 라인을 다시 집게 되고, 큐에 두 건이 쌓여 둘 다 나간다 - 되돌릴 수 없는 재고 차감이다.
 */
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

  /* 서버 `:pick` 이 대체하므로 담긴 본문은 누적이다 — 마지막 것이 그 라인의 집은 양(G2 H3). */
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

  /* 서버가 아는 것만 세면 오프라인에서 확정이 영영 열리지 않는다. */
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

/*
 * 담긴 출고는 서버에 없어 다시 조회해도 나타나지 않는다. 세지 않으면 같은 지시를 한 번 더
 * 확정할 수 있고, 두 건이 각자 멱등키를 들고 나가 재고가 두 번 깎인다.
 */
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

  /* 되돌아온 건 중 이 화면 몫을 고를 때 피킹과 출고를 함께 봐야 한다. */
  it('이 지시에서 나온 건은 피킹도 출고도 가려낸다', () => {
    expect(isOfOrder(pick, 7)).toBe(true);
    expect(isOfOrder(pick, 9)).toBe(false);
    expect(isOfOrder(issue(7), 7)).toBe(true);
    expect(isOfOrder(issue(9), 7)).toBe(false);
  });
});

/*
 * 서버는 출고 뒤에도 집은 양을 그대로 내려주고 라인에 이미 내보낸 양을 담을 자리가 없다.
 * 빼지 않으면 같은 수량이 한 번 더 나간다.
 */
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
  /*
   * 실기 재현(omf-all-around#49) — 계획 600 인 라인을 10 만 집어 출고하면 「집은 양 = 출고한
   * 양」이라 내보낼 것이 0 이 된다. 그렇다고 지시가 끝난 것은 아니다.
   */
  const partlyIssued = line({ pickingLineId: 41, plannedQty: 600, pickedQty: 10 });
  const issuedTen = new Map([[41, 10]]);

  it('집어 둔 것을 다 내보낸 상태를 알아본다', () => {
    expect(hasIssuedAllPicked([partlyIssued], issuedTen)).toBe(true);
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

  it('담아 둔 것이 있으면 아직 다 내보낸 것이 아니다', () => {
    /* 아직 서버가 모르는 20 을 담아 두었다 — 그만큼은 내보낼 것이 남아 있다. */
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
