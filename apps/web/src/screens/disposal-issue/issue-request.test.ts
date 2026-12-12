import { messages } from '@omf-mes/i18n';
import { describe, expect, it, vi } from 'vitest';

import type { DisposalLineRow } from './disposal-selection';
import { goodsReceiptFixtures, receiptLineFixtures } from './fixtures';
import {
  describeDisposalDestination,
  DISPOSAL_DESTINATION_TYPE_CODE,
  POST_IMMEDIATELY,
  readDisposalDestination,
  SEND_TO_ERP,
  toBusinessDate,
  toDisposalLines,
  toGoodsIssueRequest,
  toIssuedLocal,
  toOccurredAt,
  toOffsetDateTime,
  type DisposalDestination,
} from './issue-request';
import type { DisposalDraft } from './types';

const t = messages.disposalIssue;

const FILLED_DRAFT: DisposalDraft = {
  codes: {
    issueType: 'SAMPLE_GI_TYPE_A',
    sourceDocumentType: 'INBOUND_RECEIPT',
    reason: 'SAMPLE_GI_REASON_A',
  },
  issuedDate: '2026-08-11',
  issuedTime: '09:30',
  remarks: '합성 비고',
  isSelfDisposal: true,
  disposalPartnerId: '',
  reason: '합성 폐기 사유 첫 줄\n둘째 줄',
};

const PARTNER_DRAFT: DisposalDraft = {
  ...FILLED_DRAFT,
  isSelfDisposal: false,
  disposalPartnerId: '9251',
};

const UNDECIDED_DRAFT: DisposalDraft = {
  ...FILLED_DRAFT,
  isSelfDisposal: false,
  disposalPartnerId: '',
};

const row = (index: number, qtyText: string): DisposalLineRow => {
  const line = receiptLineFixtures[index];

  if (line === undefined) throw new Error('픽스처 줄이 없습니다.');

  return {
    line,
    ordinal: index + 1,
    select: { kind: 'selectable' },
    isSelected: true,
    qtyText,
    qty: qtyText === '' ? { kind: 'empty' } : { kind: 'qty', value: Number(qtyText) },
    onHand: { kind: 'known', qty: 100, uomId: line.uomId },
    error: undefined,
  };
};

const receipt = goodsReceiptFixtures[0];

if (receipt === undefined) throw new Error('픽스처 전표가 없습니다.');

const NOW = new Date('2026-08-12T14:05:09+09:00');

const build = (rows: DisposalLineRow[], draft: DisposalDraft = FILLED_DRAFT) =>
  toGoodsIssueRequest({
    receipt,
    lines: toDisposalLines(rows),
    draft,
    now: NOW,
  });

describe('POST_IMMEDIATELY', () => {
  it('상수가 거짓이다', () => {
    expect(POST_IMMEDIATELY).toBe(false);
  });
});

describe('toDisposalLines', () => {
  it('고른 줄의 다섯 값을 그대로 옮긴다 — 적치 목적지가 출발 위치가 된다', () => {
    const [line] = toDisposalLines([row(0, '10')]);
    const source = receiptLineFixtures[0];

    expect(line).toEqual({
      itemId: source?.itemId,
      lotId: source?.lotId,
      issueQty: 10,
      uomId: source?.uomId,
      sourceLocationId: source?.destinationLocationId,
    });
  });

  it('수량을 읽을 수 없는 줄은 빠진다', () => {
    expect(toDisposalLines([row(0, ''), row(1, '5')])).toHaveLength(1);
  });

  it('입고 수량을 폐기 수량으로 쓰지 않는다', () => {
    const [line] = toDisposalLines([row(0, '3')]);

    expect(line?.issueQty).toBe(3);
    expect(line?.issueQty).not.toBe(receiptLineFixtures[0]?.receiptQty);
  });
});

describe('toGoodsIssueRequest', () => {
  it('postImmediately를 늘 거짓으로 명시해 싣는다', () => {
    expect(build([row(0, '10')])?.postImmediately).toBe(false);
  });

  it('초안이 달라져도 postImmediately가 갈리지 않는다', () => {
    const other = build([row(0, '10')], {
      ...FILLED_DRAFT,
      remarks: '',
      reason: '다른 사유',
      issuedTime: '23:59',
    });

    expect(other?.postImmediately).toBe(false);
  });

  it('sendToErp가 계약 기본과 같은 상수이고 초안으로 갈리지 않는다', () => {
    expect(SEND_TO_ERP).toBe(true);
    expect(build([row(0, '10')])?.sendToErp).toBe(SEND_TO_ERP);
    expect(build([row(0, '10')], { ...FILLED_DRAFT, remarks: '다른 값' })?.sendToErp).toBe(
      SEND_TO_ERP,
    );
  });

  it('replacementExpected를 싣지 않는다', () => {
    expect(build([row(0, '10')])).not.toHaveProperty('replacementExpected');
  });

  it.each(['destinationTypeCode', 'destinationId'])('자체 폐기면 본문에 %s 키가 없다', (key) => {
    const body = build([row(0, '10')]);

    expect(body).not.toBeNull();
    expect(body).not.toHaveProperty(key);
    expect(Object.keys(body ?? {})).not.toContain(key);
  });

  it('폐기 거래처를 고르면 도착지 두 키가 함께 실린다', () => {
    const body = build([row(0, '10')], PARTNER_DRAFT);

    expect(body?.destinationTypeCode).toBe(DISPOSAL_DESTINATION_TYPE_CODE);
    expect(body?.destinationId).toBe(9251);
  });

  it('자체 폐기도 거래처도 정하지 않으면 본문을 만들지 않는다', () => {
    expect(build([row(0, '10')], UNDECIDED_DRAFT)).toBeNull();
  });

  it('도착지 유형 코드가 통지가 지정한 값 하나다', () => {
    expect(DISPOSAL_DESTINATION_TYPE_CODE).toBe('DISPOSAL_SITE');
  });

  it('필드마다 출처가 다르다 — 원천은 전표, 출고 일시는 입력, 발생 시각은 제출 순간이다', () => {
    const body = build([row(0, '10')]);

    expect(body?.sourceDocumentId).toBe(receipt.goodsReceiptId);
    expect(body?.sourceWarehouseId).toBe(receipt.warehouseId);
    expect(body?.issuedAt).toBe('2026-08-11T09:30:00+07:00');
    expect(body?.occurredAt).toBe(toOccurredAt(NOW));
    expect(body?.businessDate).toBe('2026-08-11');
  });

  it('영업일이 제출 순간의 날짜가 아니다', () => {
    expect(build([row(0, '10')])?.businessDate).not.toBe('2026-08-12');
  });

  it('코드 셋을 다듬어 싣는다', () => {
    const body = build([row(0, '10')], {
      ...FILLED_DRAFT,
      codes: { ...FILLED_DRAFT.codes, issueType: '  SAMPLE_GI_TYPE_A  ' },
    });

    expect(body?.issueTypeCode).toBe('SAMPLE_GI_TYPE_A');
    expect(body?.sourceDocumentTypeCode).toBe('INBOUND_RECEIPT');
    expect(body?.reasonCode).toBe('SAMPLE_GI_REASON_A');
  });

  it('비운 비고는 키 자체를 싣지 않는다', () => {
    expect(build([row(0, '10')], { ...FILLED_DRAFT, remarks: '   ' })).not.toHaveProperty(
      'remarks',
    );
  });

  it('고른 줄이 전부 실린다', () => {
    expect(build([row(0, '10'), row(2, '2')])?.lines).toHaveLength(2);
  });

  it('보낼 줄이 없으면 본문을 만들지 않는다', () => {
    expect(build([])).toBeNull();
    expect(build([row(0, '')])).toBeNull();
  });

  it('사유 코드가 비면 본문을 만들지 않는다', () => {
    const blank = { ...FILLED_DRAFT, codes: { ...FILLED_DRAFT.codes, reason: '   ' } };

    expect(build([row(0, '10')], blank)).toBeNull();
  });

  it.each(['issueType', 'sourceDocumentType'] as const)('%s가 비면 본문을 만들지 않는다', (key) => {
    const blank = { ...FILLED_DRAFT, codes: { ...FILLED_DRAFT.codes, [key]: '' } };

    expect(build([row(0, '10')], blank)).toBeNull();
  });

  it('출고 일시가 비면 본문을 만들지 않는다', () => {
    expect(build([row(0, '10')], { ...FILLED_DRAFT, issuedDate: '' })).toBeNull();
    expect(build([row(0, '10')], { ...FILLED_DRAFT, issuedTime: '' })).toBeNull();
  });

  it('상신 사유를 전표 본문에 싣지 않는다', () => {
    expect(JSON.stringify(build([row(0, '10')]))).not.toContain('합성 폐기 사유 첫 줄');
  });
});

describe('readDisposalDestination', () => {
  it('자체 폐기를 체크하면 자체 폐기 갈래다', () => {
    expect(readDisposalDestination(FILLED_DRAFT)).toEqual({ kind: 'self' });
  });

  it('거래처를 고르면 그 번호를 든 거래처 갈래다', () => {
    expect(readDisposalDestination(PARTNER_DRAFT)).toEqual({ kind: 'partner', partnerId: 9251 });
  });

  it('아무것도 정하지 않으면 갈래가 없다', () => {
    expect(readDisposalDestination(UNDECIDED_DRAFT)).toBeNull();
  });

  it('체크한 채 거래처 값이 남아 있어도 자체 폐기로 읽는다', () => {
    expect(readDisposalDestination({ ...PARTNER_DRAFT, isSelfDisposal: true })).toEqual({
      kind: 'self',
    });
  });

  it.each(['', '   ', '0', '-1', '9251.5', '9251x', 'SAMPLE-PARTNER'])(
    '거래처 값이 %j이면 갈래가 없다',
    (disposalPartnerId) => {
      expect(readDisposalDestination({ ...PARTNER_DRAFT, disposalPartnerId })).toBeNull();
    },
  );

  it('거래처 값의 앞뒤 공백을 떼고 읽는다', () => {
    expect(readDisposalDestination({ ...PARTNER_DRAFT, disposalPartnerId: ' 9251 ' })).toEqual({
      kind: 'partner',
      partnerId: 9251,
    });
  });

  /**
   * **짝의 한쪽만 든 값은 타입이 막는다**(완료 조건 C17의 「타입 수준」).
   *
   * `@ts-expect-error`는 **오류가 나지 않으면 그 자리에서 실패한다** — 판별 유니온이 느슨해져
   * `partnerId` 없는 거래처 갈래가 만들어지는 순간 `pnpm typecheck`가 운다. 실행 시각의
   * 단언으로는 잴 수 없는 사실이라 이 형태로 남긴다.
   */
  it('거래처 갈래는 번호 없이 만들어지지 않는다', () => {
    // @ts-expect-error — 짝의 한쪽(`partnerId`)이 빠진 도착지는 타입이 거부한다.
    const broken: DisposalDestination = { kind: 'partner' };

    expect(broken.kind).toBe('partner');
  });
});

describe('describeDisposalDestination', () => {
  it('자체 폐기를 그 낱말로 보인다', () => {
    expect(describeDisposalDestination({ kind: 'self' }, null)).toBe(t.values.selfDisposal);
  });

  it('고른 거래처는 선택지에 보이던 그 글자로 보인다', () => {
    expect(
      describeDisposalDestination(
        { kind: 'partner', partnerId: 9251 },
        'SAMPLE-PARTNER-01 · 합성 폐기업체 가',
      ),
    ).toBe('SAMPLE-PARTNER-01 · 합성 폐기업체 가');
  });

  it('이름을 풀지 못하면 그 사실을 내고 번호는 내지 않는다', () => {
    const text = describeDisposalDestination({ kind: 'partner', partnerId: 9251 }, null);

    expect(text).toBe(t.values.unknown);
    expect(text).not.toContain('9251');
    expect(text).not.toBe(t.values.empty);
  });

  it('아직 정하지 않았으면 빈 글자다', () => {
    expect(describeDisposalDestination(null, null)).toBe('');
  });
});

describe('시각 파생', () => {
  it('날짜 칸과 시각 칸을 한 값으로 잇는다', () => {
    expect(toIssuedLocal({ issuedDate: '2026-08-11', issuedTime: '09:30' })).toBe(
      '2026-08-11T09:30',
    );
  });

  it('초와 공장 시간대 offset 을 붙인다 — 브라우저가 한국이어도 +07:00', () => {
    const offset = vi.spyOn(Date.prototype, 'getTimezoneOffset').mockReturnValue(-540);
    const value = toOffsetDateTime('2026-08-11T09:30');
    offset.mockRestore();

    expect(value).toBe('2026-08-11T09:30:00+07:00');
  });

  it('발생 시각은 제출 순간이고 초와 시간대 차이를 갖춘다', () => {
    expect(toOccurredAt(NOW)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/);
  });

  it('영업일은 출고 일시의 날짜 조각이다', () => {
    expect(toBusinessDate('2026-08-11T09:30')).toBe('2026-08-11');
  });
});
