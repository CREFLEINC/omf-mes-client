import { afterEach, describe, expect, it, vi } from 'vitest';

import { goodsReceipt, goodsReceiptLine, goodsReceiptLineFixtures } from './fixtures';
import {
  DESTINATION_TYPE_CODES,
  POST_IMMEDIATELY,
  toBusinessDate,
  toGoodsIssueRequest,
  toIssuedLocal,
  toOccurredAt,
  toOffsetDateTime,
  toReturnLines,
  type ReturnRequestInput,
} from './issue-request';
import { EMPTY_LINE_DRAFT, setDraftQty, toggleLineSelection, type LineDraft } from './line-draft';
import type { BalanceSource } from './on-hand';
import { describeReturnSelection, toReturnLineRows } from './return-selection';
import type { ReturnDraft } from './types';

const NOW = new Date('2026-08-11T14:30:45+09:00');

const DESTINATION_TYPE = 'PARTNER';

const DRAFT: ReturnDraft = {
  supplier: '9901',
  codes: {
    issueType: 'SAMPLE_ISSUE_TYPE_A',
    sourceDocumentType: 'GOODS_RECEIPT',
    destinationType: DESTINATION_TYPE,
    reason: 'SAMPLE_REASON_A',
  },
  issuedDate: '2026-08-06',
  issuedTime: '09:12',
  replacementExpected: false,
  sendToErp: true,
  remarks: '',
};

const NO_BALANCES: BalanceSource = { items: [], isError: false, truncated: false };

const pick = (draft: LineDraft, lineId: number, text: string): LineDraft =>
  setDraftQty(toggleLineSelection(draft, lineId), lineId, text);

const selectedLines = (draft: LineDraft, lines = goodsReceiptLineFixtures) =>
  toReturnLines(describeReturnSelection(toReturnLineRows(lines, draft, NO_BALANCES)).selectedRows);

const input = (overrides: Partial<ReturnRequestInput> = {}): ReturnRequestInput => ({
  receipt: goodsReceipt(),
  lines: selectedLines(pick(EMPTY_LINE_DRAFT, 9401, '30')),
  draft: DRAFT,
  now: NOW,
  ...overrides,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('toReturnLines — 고른 줄을 요청 라인으로 옮긴다', () => {
  it('다섯 값을 표의 줄에서 그대로 옮긴다', () => {
    expect(selectedLines(pick(EMPTY_LINE_DRAFT, 9401, '30'))).toEqual([
      {
        itemId: 9301,
        lotId: 9601,
        issueQty: 30,
        uomId: 9501,
        sourceLocationId: 9801,
      },
    ]);
  });

  it('출발 위치는 그 줄의 적치 위치다', () => {
    const line = goodsReceiptLine({ destinationLocationId: 9802 });

    expect(selectedLines(pick(EMPTY_LINE_DRAFT, 9401, '30'), [line])[0]?.sourceLocationId).toBe(
      9802,
    );
  });

  it('고르지 않은 줄은 수량이 남아 있어도 싣지 않는다', () => {
    const draft = toggleLineSelection(pick(EMPTY_LINE_DRAFT, 9401, '30'), 9401);

    expect(selectedLines(draft)).toEqual([]);
  });

  it.each([
    ['', '빈 칸'],
    ['abc', '숫자가 아닌 글자'],
    ['0', '0'],
    ['-1', '음수'],
  ])('수량이 %s(%s)인 줄은 싣지 않는다', (text) => {
    expect(selectedLines(pick(EMPTY_LINE_DRAFT, 9401, text))).toEqual([]);
  });

  it('여러 줄을 고른 차례가 아니라 표의 차례로 싣는다', () => {
    const draft = pick(pick(EMPTY_LINE_DRAFT, 9402, '5'), 9401, '30');

    expect(selectedLines(draft).map((line) => line.lotId)).toEqual([9601, 9602]);
  });

  it('소수 수량을 그대로 싣는다', () => {
    expect(selectedLines(pick(EMPTY_LINE_DRAFT, 9401, '12.5'))[0]?.issueQty).toBe(12.5);
  });
});

describe('toIssuedLocal — 두 칸을 한 값으로 잇는다', () => {
  it('날짜와 시각을 `T`로 잇는다', () => {
    expect(toIssuedLocal(DRAFT)).toBe('2026-08-06T09:12');
  });
});

describe('toOffsetDateTime — 입력칸 값에 offset을 붙인다', () => {
  it('초와 공장 시간대 offset(+07:00)을 붙인다', () => {
    expect(toOffsetDateTime('2026-08-06T09:12')).toBe('2026-08-06T09:12:00+07:00');
  });

  it('초가 이미 있으면 덧붙이지 않는다', () => {
    expect(toOffsetDateTime('2026-08-06T09:12:30')).toBe('2026-08-06T09:12:30+07:00');
  });

  it.each([-540, 300, -330])('브라우저 offset(%i분)과 무관하게 +07:00 이다', (minutes) => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(minutes);

    expect(toOffsetDateTime('2026-08-06T09:12')).toBe('2026-08-06T09:12:00+07:00');
  });
});

describe('toOccurredAt — 발생 시각은 제출 순간이다', () => {
  it('제출 순간의 초까지 싣고 offset을 붙인다', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-540);

    expect(toOccurredAt(NOW)).toBe('2026-08-11T14:30:45+09:00');
  });

  it('자정 직후의 날짜를 앞날로 적지 않는다', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-540);

    expect(toOccurredAt(new Date('2026-08-12T00:00:00+09:00'))).toBe('2026-08-12T00:00:00+09:00');
  });
});

describe('toBusinessDate — 영업일은 출고 일시의 날짜다', () => {
  it('출고 일시의 날짜 조각을 쓴다', () => {
    expect(toBusinessDate('2026-08-06T09:12')).toBe('2026-08-06');
  });

  it('자정 직전과 직후가 서로 다른 날이다', () => {
    expect(toBusinessDate('2026-08-06T23:59')).toBe('2026-08-06');
    expect(toBusinessDate('2026-08-07T00:00')).toBe('2026-08-07');
  });
});

describe('toGoodsIssueRequest — 되돌릴 수 없는 쓰기의 본문', () => {
  it('`postImmediately`를 늘 거짓으로 싣는다', () => {
    expect(toGoodsIssueRequest(input())?.postImmediately).toBe(false);
    expect(POST_IMMEDIATELY).toBe(false);
  });

  it('초안이 무엇이든 `postImmediately`가 거짓이다', () => {
    const body = toGoodsIssueRequest(
      input({ draft: { ...DRAFT, sendToErp: false, replacementExpected: true } }),
    );

    expect(body?.postImmediately).toBe(false);
  });

  it('`sendToErp`를 늘 명시해 싣는다', () => {
    expect(toGoodsIssueRequest(input())?.sendToErp).toBe(true);
    expect(toGoodsIssueRequest(input({ draft: { ...DRAFT, sendToErp: false } }))?.sendToErp).toBe(
      false,
    );
  });

  it('`sendToErp`와 `postImmediately` 키가 본문에 실제로 있다', () => {
    const body = toGoodsIssueRequest(input());

    expect(body).not.toBeNull();
    expect(Object.keys(body ?? {})).toEqual(
      expect.arrayContaining(['sendToErp', 'postImmediately']),
    );
  });

  it('원천 문서와 창고가 고른 입고 전표에서 온다', () => {
    const body = toGoodsIssueRequest(
      input({ receipt: goodsReceipt({ goodsReceiptId: 9002, warehouseId: 9702 }) }),
    );

    expect(body?.sourceDocumentId).toBe(9002);
    expect(body?.sourceWarehouseId).toBe(9702);
  });

  it('공급사 반품 처분이 있으면 원천 문서가 그 처분이고 창고는 입고 전표에서 온다', () => {
    const body = toGoodsIssueRequest(input({ disposition: { dispositionDecisionId: 7001 } }));

    expect(body?.sourceDocumentTypeCode).toBe('DISPOSITION_DECISION');
    expect(body?.sourceDocumentId).toBe(7001);
    expect(body?.sourceWarehouseId).toBe(9701);
  });

  it('도착지가 고른 공급사의 번호다', () => {
    expect(toGoodsIssueRequest(input())?.destinationId).toBe(9901);
  });

  it('코드 넷을 앞뒤 공백을 떼고 싣는다', () => {
    const body = toGoodsIssueRequest(
      input({
        draft: {
          ...DRAFT,
          codes: {
            issueType: '  SAMPLE_ISSUE_TYPE_A  ',
            sourceDocumentType: ' GOODS_RECEIPT ',
            destinationType: ` ${DESTINATION_TYPE} `,
            reason: ' SAMPLE_REASON_A ',
          },
        },
      }),
    );

    expect(body?.issueTypeCode).toBe('SAMPLE_ISSUE_TYPE_A');
    expect(body?.sourceDocumentTypeCode).toBe('GOODS_RECEIPT');
    expect(body?.destinationTypeCode).toBe(DESTINATION_TYPE);
    expect(body?.reasonCode).toBe('SAMPLE_REASON_A');
  });

  it('출고 일시가 날짜·시각 두 칸에서 온다', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-540);

    expect(toGoodsIssueRequest(input())?.issuedAt).toBe('2026-08-06T09:12:00+07:00');
  });

  it('발생 시각은 제출 순간이라 출고 일시와 다르다', () => {
    vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-540);

    const body = toGoodsIssueRequest(input());

    expect(body?.occurredAt).toBe('2026-08-11T14:30:45+09:00');
    expect(body?.occurredAt).not.toBe(body?.issuedAt);
  });

  it('영업일이 출고 일자와 같고 제출 날짜와 다르다', () => {
    const body = toGoodsIssueRequest(input());

    expect(body?.businessDate).toBe('2026-08-06');
    expect(body?.businessDate).not.toBe('2026-08-11');
  });

  it('대체입고 예정을 초안 그대로 싣는다', () => {
    expect(toGoodsIssueRequest(input())?.replacementExpected).toBe(false);
    expect(
      toGoodsIssueRequest(input({ draft: { ...DRAFT, replacementExpected: true } }))
        ?.replacementExpected,
    ).toBe(true);
  });

  it('비고가 비어 있으면 키를 싣지 않는다', () => {
    expect(toGoodsIssueRequest(input())).not.toHaveProperty('remarks');
  });

  it('비고가 공백만이어도 키를 싣지 않는다', () => {
    expect(toGoodsIssueRequest(input({ draft: { ...DRAFT, remarks: '   ' } }))).not.toHaveProperty(
      'remarks',
    );
  });

  it('비고를 앞뒤 공백을 떼고 싣는다', () => {
    expect(
      toGoodsIssueRequest(input({ draft: { ...DRAFT, remarks: '  합성 비고  ' } }))?.remarks,
    ).toBe('합성 비고');
  });

  it('보낼 줄이 없으면 본문을 만들지 않는다', () => {
    expect(toGoodsIssueRequest(input({ lines: [] }))).toBeNull();
  });

  it('고른 줄이 하나도 없으면 본문을 만들지 않는다', () => {
    expect(toGoodsIssueRequest(input({ lines: selectedLines(EMPTY_LINE_DRAFT) }))).toBeNull();
  });

  it('줄을 표의 값 그대로 싣는다', () => {
    const body = toGoodsIssueRequest(
      input({ lines: selectedLines(pick(pick(EMPTY_LINE_DRAFT, 9401, '30'), 9402, '5')) }),
    );

    expect(body?.lines).toEqual([
      { itemId: 9301, lotId: 9601, issueQty: 30, uomId: 9501, sourceLocationId: 9801 },
      { itemId: 9302, lotId: 9602, issueQty: 5, uomId: 9501, sourceLocationId: 9802 },
    ]);
  });

  it('계약 필수 열 전부와 화면이 늘 명시하는 둘을 싣는다', () => {
    expect(Object.keys(toGoodsIssueRequest(input()) ?? {}).sort()).toEqual(
      [
        'businessDate',
        'destinationId',
        'destinationTypeCode',
        'issuedAt',
        'issueTypeCode',
        'lines',
        'occurredAt',
        'postImmediately',
        'reasonCode',
        'replacementExpected',
        'sendToErp',
        'sourceDocumentId',
        'sourceDocumentTypeCode',
        'sourceWarehouseId',
      ].sort(),
    );
  });

  it('보유 수량과 상한 판정을 본문에 싣지 않는다', () => {
    const body = toGoodsIssueRequest(input());

    expect(body).not.toHaveProperty('onHandQty');
    expect(body).not.toHaveProperty('availableQty');
  });
});

describe('toGoodsIssueRequest — 도착지 유형 협착 가드', () => {
  const withDestinationType = (destinationType: string): ReturnRequestInput =>
    input({ draft: { ...DRAFT, codes: { ...DRAFT.codes, destinationType } } });

  it('계약이 정한 값이 아닌 도착지 유형이면 본문을 만들지 않는다', () => {
    expect(toGoodsIssueRequest(withDestinationType('SAMPLE_DESTINATION_TYPE_A'))).toBeNull();
  });

  it.each(['partner', 'PARTNER_X', 'PART NER', 'toString'])(
    '계약 값과 비슷하기만 한 코드(%s)도 막는다',
    (destinationType) => {
      expect(toGoodsIssueRequest(withDestinationType(destinationType))).toBeNull();
    },
  );

  it('도착지 유형이 비어 있으면 본문을 만들지 않는다', () => {
    expect(toGoodsIssueRequest(withDestinationType(''))).toBeNull();
    expect(toGoodsIssueRequest(withDestinationType('   '))).toBeNull();
  });

  it('계약이 정한 값 셋을 모두 그대로 싣는다', () => {
    const codes = Object.keys(DESTINATION_TYPE_CODES);

    expect(codes).toHaveLength(3);

    for (const code of codes) {
      expect(toGoodsIssueRequest(withDestinationType(code))?.destinationTypeCode).toBe(code);
    }
  });
});

describe('toReturnLines — 출발 위치는 LOT 이 지금 놓인 위치다(omf-all-around#282)', () => {
  const balancesAt = (entries: { locationId: number; onHandQty: number }[]): BalanceSource => ({
    items: [
      {
        itemId: 9301,
        entries: entries.map((entry) => ({ lotId: 9601, uomId: 9501, ...entry })),
        isLoading: false,
        isError: false,
        truncated: false,
      },
    ],
    isError: false,
    truncated: false,
  });
  const linesWith = (balances: BalanceSource, qty: string) =>
    toReturnLines(
      describeReturnSelection(
        toReturnLineRows([goodsReceiptLine()], pick(EMPTY_LINE_DRAFT, 9401, qty), balances),
      ).selectedRows,
    );

  it('적치가 끝나 입고 위치(9801)가 비었으면 보관 위치(9811)에서 뺀다', () => {
    expect(
      linesWith(
        balancesAt([
          { locationId: 9801, onHandQty: 0 },
          { locationId: 9811, onHandQty: 50 },
        ]),
        '50',
      ),
    ).toEqual([{ itemId: 9301, lotId: 9601, issueQty: 50, uomId: 9501, sourceLocationId: 9811 }]);
  });

  it('적치 전(입고 위치에 남아 있음)이면 입고 위치에서 뺀다 — 지금과 같다', () => {
    expect(
      linesWith(
        balancesAt([
          { locationId: 9801, onHandQty: 50 },
          { locationId: 9811, onHandQty: 80 },
        ]),
        '30',
      ),
    ).toEqual([{ itemId: 9301, lotId: 9601, issueQty: 30, uomId: 9501, sourceLocationId: 9801 }]);
  });

  it('한 위치로 모자라면 보유가 많은 위치부터 위치마다 한 줄씩 나눈다', () => {
    expect(
      linesWith(
        balancesAt([
          { locationId: 9812, onHandQty: 20 },
          { locationId: 9811, onHandQty: 30 },
        ]),
        '45',
      ),
    ).toEqual([
      { itemId: 9301, lotId: 9601, issueQty: 30, uomId: 9501, sourceLocationId: 9811 },
      { itemId: 9301, lotId: 9601, issueQty: 15, uomId: 9501, sourceLocationId: 9812 },
    ]);
  });

  it('위치를 확인하지 못했으면 입고 위치 한 줄이다', () => {
    expect(linesWith(NO_BALANCES, '30')).toEqual([
      { itemId: 9301, lotId: 9601, issueQty: 30, uomId: 9501, sourceLocationId: 9801 },
    ]);
  });
});
