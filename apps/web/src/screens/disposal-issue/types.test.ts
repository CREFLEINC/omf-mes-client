import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_DISPOSAL_DRAFT,
  formatDateTime,
  hasAnyDisposalDraftValue,
  readableName,
  withSelfDisposal,
  toBalanceView,
  toIssueDetailResult,
  toIssueLineView,
  toIssueView,
  toReasonLines,
  toReceiptLineView,
  toReceiptView,
  type BalanceResponse,
  type DisposalDraft,
  type IssueLineResponse,
  type IssueResponse,
  type ReceiptLineResponse,
  type ReceiptResponse,
} from './types';

const t = messages.disposalIssue;

const response = (overrides: Partial<ReceiptResponse> = {}): ReceiptResponse => ({
  goodsReceiptId: 9001,
  goodsReceiptNo: 'GR-2026-900001',
  receiptTypeCode: 'SAMPLE_GR_TYPE_A',
  plantId: 9101,
  warehouseId: 9701,
  receiptDatetime: '2026-08-06T09:12:00+09:00',
  statusCode: 'SAMPLE_GR_STATUS_A',
  sourceDocumentTypeCode: 'INBOUND_RECEIPT',
  sourceDocumentId: 9201,
  reasonCode: 'SAMPLE_GR_REASON_A',
  remarks: '합성 비고',
  erpMessageQueued: true,
  ...overrides,
});

describe('toReceiptView', () => {
  it('화면이 쓰는 여섯만 옮긴다', () => {
    expect(toReceiptView(response())).toEqual({
      goodsReceiptId: 9001,
      goodsReceiptNo: 'GR-2026-900001',
      receiptTypeCode: 'SAMPLE_GR_TYPE_A',
      warehouseId: 9701,
      receiptDatetime: '2026-08-06T09:12:00+09:00',
      statusCode: 'SAMPLE_GR_STATUS_A',
    });
  });

  it('공장·원천 문서·사유·비고·ERP 적재는 옮기지 않는다', () => {
    const view: Record<string, unknown> = { ...toReceiptView(response()) };

    for (const key of [
      'plantId',
      'sourceDocumentTypeCode',
      'sourceDocumentId',
      'reasonCode',
      'remarks',
      'erpMessageQueued',
    ]) {
      expect(view).not.toHaveProperty(key);
    }
  });

  it('코드를 해석하지 않고 그대로 옮긴다', () => {
    const view = toReceiptView(response({ statusCode: '알 수 없는 코드' }));

    expect(view.statusCode).toBe('알 수 없는 코드');
  });
});

const lineResponse = (overrides: Partial<ReceiptLineResponse> = {}): ReceiptLineResponse => ({
  goodsReceiptLineId: 9401,
  goodsReceiptId: 9001,
  lineNo: 1,
  inboundReceiptLineId: 9501,
  itemId: 9301,
  lotId: 9601,
  receiptQty: 100,
  uomId: 9801,
  qualityStatusCode: 'SAMPLE_QUALITY_A',
  inventoryStatusCode: 'AVAILABLE',
  destinationLocationId: 9901,
  inventoryTransactionLineId: 9111,
  ...overrides,
});

describe('toReceiptLineView', () => {
  it('화면이 쓰는 여섯만 옮긴다', () => {
    expect(toReceiptLineView(lineResponse())).toEqual({
      goodsReceiptLineId: 9401,
      itemId: 9301,
      lotId: 9601,
      receiptQty: 100,
      uomId: 9801,
      destinationLocationId: 9901,
    });
  });

  it('상태 코드·줄번호·원장 라인·전표 번호는 옮기지 않는다', () => {
    const view: Record<string, unknown> = { ...toReceiptLineView(lineResponse()) };

    for (const key of [
      'goodsReceiptId',
      'lineNo',
      'inboundReceiptLineId',
      'qualityStatusCode',
      'inventoryStatusCode',
      'inventoryTransactionLineId',
    ]) {
      expect(view).not.toHaveProperty(key);
    }
  });
});

const balanceResponse = (overrides: Partial<BalanceResponse> = {}): BalanceResponse =>
  ({
    groupBy: 'LOT',
    itemId: 9301,
    lotId: 9601,
    warehouseId: 9701,
    ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
    onHandQty: 100,
    reservedQty: 20,
    pickedQty: 5,
    blockedQty: 30,
    availableQty: 45,
    uomId: 9801,
    ...overrides,
  }) as BalanceResponse;

describe('toBalanceView', () => {
  it('묶은 축·LOT·보유 수량·단위만 옮긴다', () => {
    expect(toBalanceView(balanceResponse())).toEqual({
      groupBy: 'LOT',
      lotId: 9601,
      onHandQty: 100,
      uomId: 9801,
    });
  });

  it('가용·예약·피킹·보류 수량은 옮기지 않는다', () => {
    const view: Record<string, unknown> = { ...toBalanceView(balanceResponse()) };

    for (const key of ['availableQty', 'reservedQty', 'pickedQty', 'blockedQty']) {
      expect(view).not.toHaveProperty(key);
    }
  });

  it('LOT이 없는 줄은 없음으로 옮긴다', () => {
    expect(toBalanceView(balanceResponse({ groupBy: 'ITEM', lotId: undefined })).lotId).toBeNull();
  });
});

describe('formatDateTime', () => {
  it('날짜와 분까지 공장 시각(UTC+7)으로 낸다', () => {
    expect(formatDateTime('2026-08-06T09:12:00+09:00')).toBe('2026-08-06 07:12');
  });

  it('같은 순간이면 offset이 달라도 같은 공장 시각을 낸다', () => {
    expect(formatDateTime('2026-08-06T02:12:00Z')).toBe('2026-08-06 09:12');
    expect(formatDateTime('2026-08-06T11:12:00+09:00')).toBe('2026-08-06 09:12');
    expect(formatDateTime('2026-08-05T21:12:00-05:00')).toBe('2026-08-06 09:12');
  });

  it('다른 순간이면 다른 시각을 내고, 자정을 넘으면 날짜도 바뀐다', () => {
    expect(formatDateTime('2026-08-06T09:12:00Z')).toBe('2026-08-06 16:12');
    expect(formatDateTime('2026-08-06T09:12:00-05:00')).toBe('2026-08-06 21:12');
    expect(formatDateTime('2026-08-06T18:30:00Z')).toBe('2026-08-07 01:30');
  });

  it('알아보지 못한 값은 원문을 낸다', () => {
    expect(formatDateTime('2026-08-06')).toBe('2026-08-06');
    expect(formatDateTime('')).toBe('');
  });
});

const issueResponse = (overrides: Partial<IssueResponse> = {}): IssueResponse => ({
  goodsIssueId: 9501,
  goodsIssueNo: 'GI-2026-950001',
  issueTypeCode: 'SAMPLE_GI_TYPE_A',
  sourceDocumentTypeCode: 'GOODS_RECEIPT',
  sourceDocumentId: 9001,
  sourceWarehouseId: 9701,
  destinationWarehouse: null,
  leadItem: null,
  itemCount: 1,
  lotCount: 1,
  issueRequestNo: null,
  workOrderNo: null,
  destinationTypeCode: 'DISPOSAL_SITE',
  destinationId: 9561,
  issuedAt: '2026-08-08T14:20:00+09:00',
  statusCode: 'SAMPLE_GI_STATUS_A',
  reasonCode: 'SAMPLE_GI_REASON_A',
  replacementExpected: false,
  approvalRequestId: 9521,
  erpMessageQueued: true,
  remarks: '합성 비고',
  ...overrides,
});

describe('toIssueView', () => {
  it('화면이 쓰는 열하나만 옮긴다', () => {
    expect(toIssueView(issueResponse())).toEqual({
      goodsIssueId: 9501,
      goodsIssueNo: 'GI-2026-950001',
      issueTypeCode: 'SAMPLE_GI_TYPE_A',
      sourceWarehouseId: 9701,
      issuedAt: '2026-08-08T14:20:00+09:00',
      statusCode: 'SAMPLE_GI_STATUS_A',
      reasonCode: 'SAMPLE_GI_REASON_A',
      destinationTypeCode: 'DISPOSAL_SITE',
      destinationId: 9561,
      approvalRequestId: 9521,
      erpMessageQueued: true,
    });
  });

  it('도착지 짝은 옮기고 원천 문서·대체 입고·비고는 옮기지 않는다', () => {
    const view: Record<string, unknown> = { ...toIssueView(issueResponse()) };

    expect(view).toHaveProperty('destinationTypeCode');
    expect(view).toHaveProperty('destinationId');

    for (const key of [
      'sourceDocumentTypeCode',
      'sourceDocumentId',
      'replacementExpected',
      'remarks',
    ]) {
      expect(view).not.toHaveProperty(key);
    }
  });

  it('도착지가 없는 전표는 짝을 함께 없음으로 옮긴다', () => {
    const view = toIssueView(
      issueResponse({ destinationTypeCode: undefined, destinationId: undefined }),
    );

    expect(view.destinationTypeCode).toBeNull();
    expect(view.destinationId).toBeNull();
  });

  it('널로 온 도착지도 없음으로 옮긴다', () => {
    const view = toIssueView(issueResponse({ destinationTypeCode: null, destinationId: null }));

    expect(view.destinationTypeCode).toBeNull();
    expect(view.destinationId).toBeNull();
  });

  it('선택 필드가 없으면 없음으로 옮긴다', () => {
    const view = toIssueView(
      issueResponse({
        reasonCode: undefined,
        approvalRequestId: undefined,
        erpMessageQueued: undefined,
      }),
    );

    expect(view.reasonCode).toBeNull();
    expect(view.approvalRequestId).toBeNull();
    expect(view.erpMessageQueued).toBeNull();
  });

  it('널로 온 값도 없음으로 옮긴다', () => {
    const view = toIssueView(issueResponse({ reasonCode: null, approvalRequestId: null }));

    expect(view.reasonCode).toBeNull();
    expect(view.approvalRequestId).toBeNull();
  });

  it('ERP 적재 거짓을 없음으로 접지 않는다', () => {
    expect(toIssueView(issueResponse({ erpMessageQueued: false })).erpMessageQueued).toBe(false);
  });
});

const issueLineResponse = (overrides: Partial<IssueLineResponse> = {}): IssueLineResponse => ({
  goodsIssueLineId: 9511,
  goodsIssueId: 9501,
  lineNo: 1,
  pickingLineId: null,
  itemId: 9301,
  lotId: 9601,
  lotNo: 'SYN-LOT-9601',
  issueQty: 40,
  uomId: 9801,
  sourceLocationId: 9901,
  inventoryTransactionLineId: 9531,
  ...overrides,
});

describe('toIssueLineView', () => {
  it('화면이 쓰는 일곱만 옮긴다', () => {
    expect(toIssueLineView(issueLineResponse())).toEqual({
      goodsIssueLineId: 9511,
      itemId: 9301,
      lotId: 9601,
      issueQty: 40,
      uomId: 9801,
      sourceLocationId: 9901,
      inventoryTransactionLineId: 9531,
    });
  });

  it('전기되지 않은 줄은 원장 라인이 없음이다', () => {
    expect(
      toIssueLineView(issueLineResponse({ inventoryTransactionLineId: null }))
        .inventoryTransactionLineId,
    ).toBeNull();
    expect(
      toIssueLineView(issueLineResponse({ inventoryTransactionLineId: undefined }))
        .inventoryTransactionLineId,
    ).toBeNull();
  });

  it('줄번호·전표 번호·피킹 라인은 옮기지 않는다', () => {
    const view: Record<string, unknown> = { ...toIssueLineView(issueLineResponse()) };

    for (const key of ['goodsIssueId', 'lineNo', 'pickingLineId']) {
      expect(view).not.toHaveProperty(key);
    }
  });
});

describe('readableName', () => {
  it('이름이 있으면 그대로 낸다', () => {
    expect(readableName('합성 상신자 가', '없음')).toBe('합성 상신자 가');
  });

  it('빈 값·공백만이면 그 사실을 적는다', () => {
    expect(readableName('', '없음')).toBe('없음');
    expect(readableName('   ', '없음')).toBe('없음');
  });

  it('이름 안의 공백은 건드리지 않는다', () => {
    expect(readableName(' 합성 상신자 가 ', '없음')).toBe(' 합성 상신자 가 ');
  });
});

describe('toReasonLines', () => {
  it('줄 단위로 나눈다', () => {
    expect(toReasonLines('첫 줄\n둘째 줄')).toEqual(['첫 줄', '둘째 줄']);
    expect(toReasonLines('첫 줄\r\n둘째 줄')).toEqual(['첫 줄', '둘째 줄']);
  });

  it('빈 줄과 들여쓰기를 지우지 않는다', () => {
    expect(toReasonLines('첫 줄\n\n  들여쓴 줄')).toEqual(['첫 줄', '', '  들여쓴 줄']);
  });

  it('사유가 비었으면 그 사실을 적는다', () => {
    expect(toReasonLines('')).toEqual([t.values.emptyReason]);
    expect(toReasonLines('   ')).toEqual([t.values.emptyReason]);
  });
});

describe('toIssueDetailResult', () => {
  it('헤더와 라인을 함께 옮긴다', () => {
    const result = toIssueDetailResult({
      goodsIssue: issueResponse(),
      lines: [issueLineResponse()],
    });

    expect(result.issue.goodsIssueNo).toBe(issueResponse().goodsIssueNo);
    expect(result.lines).toHaveLength(1);
    expect(result.lines[0]?.issueQty).toBe(issueLineResponse().issueQty);
  });

  it('라인이 없는 전표도 그대로 옮긴다', () => {
    expect(toIssueDetailResult({ goodsIssue: issueResponse(), lines: [] }).lines).toEqual([]);
  });
});

describe('hasAnyDisposalDraftValue', () => {
  it('빈 초안에는 버릴 것이 없다', () => {
    expect(hasAnyDisposalDraftValue(EMPTY_DISPOSAL_DRAFT)).toBe(false);
  });

  it.each([
    ['codes', { codes: { ...EMPTY_DISPOSAL_DRAFT.codes, issueType: 'SAMPLE_GI_TYPE_A' } }],
    ['issuedDate', { issuedDate: '2026-08-11' }],
    ['issuedTime', { issuedTime: '09:30' }],
    ['remarks', { remarks: '비고' }],
    ['reason', { reason: '사유' }],
    ['isSelfDisposal', { isSelfDisposal: true }],
    ['disposalPartnerId', { disposalPartnerId: '9251' }],
  ] as const)('%s 하나만 채워도 버릴 것이 있다', (_name, patch) => {
    expect(hasAnyDisposalDraftValue({ ...EMPTY_DISPOSAL_DRAFT, ...patch })).toBe(true);
  });
});

describe('withSelfDisposal', () => {
  const CHOSEN: DisposalDraft = { ...EMPTY_DISPOSAL_DRAFT, disposalPartnerId: '9251' };

  it('체크하면 고른 거래처를 함께 비운다', () => {
    const next = withSelfDisposal(CHOSEN, true);

    expect(next.isSelfDisposal).toBe(true);
    expect(next.disposalPartnerId).toBe('');
  });

  it('체크를 풀면 체크만 풀린다', () => {
    const next = withSelfDisposal(withSelfDisposal(CHOSEN, true), false);

    expect(next.isSelfDisposal).toBe(false);
    expect(next.disposalPartnerId).toBe('');
  });

  it('값을 든 초안에 해제만 걸면 값이 그대로다', () => {
    const next = withSelfDisposal({ ...CHOSEN, isSelfDisposal: true }, false);

    expect(next.isSelfDisposal).toBe(false);
    expect(next.disposalPartnerId).toBe('9251');
  });

  it('다른 칸은 그대로 둔다', () => {
    const draft: DisposalDraft = {
      ...CHOSEN,
      codes: { ...CHOSEN.codes, issueType: 'SAMPLE_GI_TYPE_A' },
      issuedDate: '2026-08-11',
      issuedTime: '09:30',
      remarks: '합성 비고',
      reason: '합성 사유',
    };
    const next = withSelfDisposal(draft, true);

    expect(next.codes).toEqual(draft.codes);
    expect(next.issuedDate).toBe('2026-08-11');
    expect(next.issuedTime).toBe('09:30');
    expect(next.remarks).toBe('합성 비고');
    expect(next.reason).toBe('합성 사유');
  });
});
