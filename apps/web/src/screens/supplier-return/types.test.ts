import { describe, expect, it } from 'vitest';

import {
  formatDateTime,
  toBalanceView,
  toReceiptLineView,
  toReceiptView,
  type BalanceResponse,
  type ReceiptLineResponse,
  type ReceiptResponse,
} from './types';

const receiptResponse: ReceiptResponse = {
  goodsReceiptId: 9001,
  goodsReceiptNo: 'GR-2026-900001',
  receiptTypeCode: 'SAMPLE_GR_TYPE_A',
  plantId: 9201,
  warehouseId: 9701,
  receiptDatetime: '2026-08-06T09:12:00+09:00',
  statusCode: 'SAMPLE_GR_STATUS_A',
  sourceDocumentTypeCode: 'INBOUND_RECEIPT',
  sourceDocumentId: 9051,
  reasonCode: 'SAMPLE_REASON_A',
  remarks: '합성 비고',
  erpMessageQueued: true,
};

const lineResponse: ReceiptLineResponse = {
  goodsReceiptLineId: 9401,
  goodsReceiptId: 9001,
  lineNo: 1,
  inboundReceiptLineId: 9051,
  itemId: 9301,
  lotId: 9601,
  receiptQty: 100,
  uomId: 9501,
  qualityStatusCode: 'SAMPLE_QUALITY_A',
  inventoryStatusCode: 'AVAILABLE',
  destinationLocationId: 9801,
  inventoryTransactionLineId: 9903,
};

describe('toReceiptView', () => {
  it('화면이 쓰는 여섯 값만 옮긴다', () => {
    expect(toReceiptView(receiptResponse)).toEqual({
      goodsReceiptId: 9001,
      goodsReceiptNo: 'GR-2026-900001',
      receiptTypeCode: 'SAMPLE_GR_TYPE_A',
      warehouseId: 9701,
      receiptDatetime: '2026-08-06T09:12:00+09:00',
      statusCode: 'SAMPLE_GR_STATUS_A',
    });
  });

  it('공장·원천 문서·사유·비고·ERP 적재 여부를 담지 않는다', () => {
    const view: Record<string, unknown> = { ...toReceiptView(receiptResponse) };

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
});

describe('toReceiptLineView', () => {
  it('반품 라인을 만들 수 있는 다섯과 그 줄의 식별자만 옮긴다', () => {
    expect(toReceiptLineView(lineResponse)).toEqual({
      goodsReceiptLineId: 9401,
      itemId: 9301,
      lotId: 9601,
      receiptQty: 100,
      uomId: 9501,
      destinationLocationId: 9801,
    });
  });

  it('줄번호·원천 라인·품질/재고 상태·원장 라인을 담지 않는다', () => {
    const view: Record<string, unknown> = { ...toReceiptLineView(lineResponse) };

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

  it('수량 0과 소수를 그대로 옮긴다', () => {
    expect(toReceiptLineView({ ...lineResponse, receiptQty: 0 }).receiptQty).toBe(0);
    expect(toReceiptLineView({ ...lineResponse, receiptQty: 12.5 }).receiptQty).toBe(12.5);
  });
});

const balanceResponse: BalanceResponse = {
  groupBy: 'LOCATION',
  warehouseId: 9701,
  itemId: 9301,
  lotId: 9601,
  locationId: 9801,
  ownershipTypeCode: 'SAMPLE_OWNERSHIP_A',
  onHandQty: 80,
  reservedQty: 60,
  pickedQty: 5,
  blockedQty: 5,
  inTransitQty: 0,
  availableQty: 10,
  uomId: 9501,
};

describe('toBalanceView', () => {
  it('보유 수량·자재 LOT·위치·단위만 옮긴다', () => {
    expect(toBalanceView(balanceResponse)).toEqual({
      lotId: 9601,
      locationId: 9801,
      onHandQty: 80,
      uomId: 9501,
    });
  });

  it('보유 수량으로 옮긴다 — 가용 수량이 아니다', () => {
    expect(toBalanceView(balanceResponse).onHandQty).toBe(80);
    expect(balanceResponse.availableQty).not.toBe(balanceResponse.onHandQty);
  });

  it('예약·피킹·보류·가용 수량과 소유·상태 코드를 담지 않는다', () => {
    const view: Record<string, unknown> = { ...toBalanceView(balanceResponse) };

    for (const key of [
      'reservedQty',
      'pickedQty',
      'blockedQty',
      'availableQty',
      'ownershipTypeCode',
      'qualityStatusCode',
      'inventoryStatusCode',
      'groupBy',
      'warehouseId',
      'itemId',
      'heldLotCount',
    ]) {
      expect(view).not.toHaveProperty(key);
    }
  });

  it('자재 LOT이 오지 않으면 없음으로 옮긴다', () => {
    expect(toBalanceView({ ...balanceResponse, lotId: null }).lotId).toBeNull();
    expect(toBalanceView({ ...balanceResponse, lotId: undefined }).lotId).toBeNull();
  });

  it('보유 수량이 0이나 음수여도 그대로 옮긴다', () => {
    expect(toBalanceView({ ...balanceResponse, onHandQty: 0 }).onHandQty).toBe(0);
    expect(toBalanceView({ ...balanceResponse, onHandQty: -3 }).onHandQty).toBe(-3);
  });
});

describe('formatDateTime', () => {
  it('날짜와 시각을 공장 시각(UTC+7)으로 낸다', () => {
    expect(formatDateTime('2026-08-06T09:12:00+09:00')).toBe('2026-08-06 07:12');
  });

  it('같은 순간이면 offset이 달라도 같은 공장 시각을 낸다', () => {
    expect(formatDateTime('2026-08-06T23:50:00+00:00')).toBe('2026-08-07 06:50');
    expect(formatDateTime('2026-08-07T01:50:00+02:00')).toBe('2026-08-07 06:50');
    expect(formatDateTime('2026-08-07T08:50:00+09:00')).toBe('2026-08-07 06:50');
  });

  it('다른 순간이면 다른 시각을 낸다', () => {
    expect(formatDateTime('2026-08-06T23:50:00+09:00')).toBe('2026-08-06 21:50');
  });

  it('형식이 아니면 원문을 그대로 낸다', () => {
    expect(formatDateTime('2026/08/06')).toBe('2026/08/06');
    expect(formatDateTime('')).toBe('');
  });
});
