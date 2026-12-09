import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { lotFixture, shipmentFixture } from './fixtures';
import { activeLines, setLineQty, toLineDrafts } from './line-draft';
import { toCheck, type CheckInput } from './lock';
import {
  EMPTY_RECEIPT_DRAFT,
  toGoodsReceiptBody,
  toLocalDate,
  toOffsetDateTime,
} from './receipt-body';
import { toLotLineSource, toReturnLineSources, type WarehouseView } from './types';

const warehouse: WarehouseView = {
  warehouseId: 1003,
  plantId: 11,
  warehouseCode: 'SYN-WH-3',
  warehouseName: '합성 불량창고',
  isDefect: true,
  isActive: true,
};
const now = new Date(2026, 8, 3, 14, 5, 9);

describe('toGoodsReceiptBody — 되돌릴 수 없는 본문', () => {
  it('원 출하가 있으면 원천 문서와 배분 번호를 싣고 보류·판정 전으로 고정한다', () => {
    const lines = activeLines(
      setLineQty(toLineDrafts(toReturnLineSources(shipmentFixture())), 'alloc:9921', '120'),
    );
    const body = toGoodsReceiptBody({
      shipmentId: 9901,
      warehouse,
      locationId: 3102,
      lines,
      draft: { ...EMPTY_RECEIPT_DRAFT, reasonCode: 'QUALITY_DEFECT', remarks: ' 상단 긁힘 ' },
      now,
    });

    expect(body).toEqual({
      receiptTypeCode: 'RETURN',
      plantId: 11,
      warehouseId: 1003,
      receiptDatetime: toOffsetDateTime(now),
      businessDate: '2026-09-03',
      sourceDocumentTypeCode: 'SHIPMENT',
      sourceDocumentId: 9901,
      reasonCode: 'QUALITY_DEFECT',
      remarks: '상단 긁힘',
      lines: [
        {
          itemId: 2003,
          lotId: 8301,
          receiptQty: 120,
          uomId: 7001,
          qualityStatusCode: 'INSPECTION_PENDING',
          inventoryStatusCode: 'ON_HOLD',
          destinationLocationId: 3102,
          originalShipmentLotAllocationId: 9921,
        },
      ],
    });
  });

  /* 원 출하를 못 찾는 갈래가 정상이다 — 원천 문서 «둘 다» 비우고 배분 번호도 비운다. */
  it('원 출하가 없으면 원천 문서·배분 번호·빈 사유를 싣지 않는다', () => {
    const drafts = setLineQty(
      [{ source: toLotLineSource(lotFixture()), qtyText: '' }],
      'lot:8309',
      '40',
    );
    const body = toGoodsReceiptBody({
      shipmentId: null,
      warehouse,
      locationId: 3102,
      lines: activeLines(drafts),
      draft: EMPTY_RECEIPT_DRAFT,
      now,
    });

    expect(body).not.toHaveProperty('sourceDocumentTypeCode');
    expect(body).not.toHaveProperty('sourceDocumentId');
    expect(body).not.toHaveProperty('reasonCode');
    expect(body).not.toHaveProperty('remarks');
    expect(body.lines[0]).not.toHaveProperty('originalShipmentLotAllocationId');
    expect(body.lines[0]).not.toHaveProperty('inboundReceiptLineId');
  });

  it('일시는 offset 이 붙고 영업일은 그 날짜다', () => {
    expect(toOffsetDateTime(now)).toMatch(/^2026-09-03T14:05:09[+-]\d{2}:\d{2}$/);
    expect(toLocalDate(now)).toBe('2026-09-03');
  });
});

describe('toCheck — 바닥 점검 줄', () => {
  const t = messages.returnReceipt;
  const base: CheckInput = {
    isDirect: false,
    isCancelled: false,
    lineCount: 0,
    activeLineCount: 0,
    totalText: null,
    lineErrors: [],
    warehouse: null,
    locationCode: null,
    needsReason: false,
    isSaving: false,
    writeError: null,
  };
  const filled: CheckInput = {
    ...base,
    lineCount: 2,
    activeLineCount: 1,
    totalText: '120 EA',
    warehouse: { code: 'SYN-WH-3', isDefect: true },
    locationCode: 'R-01-02',
  };

  it('남은 일은 줄 없음 → 수량 오류 → 수량 없음 → 창고 → 위치 → 사유 차례로 하나씩 말한다', () => {
    expect(toCheck(base).text).toBe(t.check.noLines);
    expect(toCheck({ ...base, isDirect: true }).text).toBe(t.check.noLotYet);
    expect(toCheck({ ...base, lineCount: 2 }).text).toBe(t.check.noQty);
    expect(toCheck({ ...base, lineCount: 2, activeLineCount: 1 }).text).toBe(t.check.noWarehouse);
    expect(toCheck({ ...filled, locationCode: null }).text).toBe(t.check.noLocation);
    expect(toCheck({ ...filled, needsReason: true }).text).toBe(t.check.noReason);
    expect(toCheck({ ...filled, needsReason: true }).canSubmit).toBe(false);
  });

  it('수량이 틀린 줄은 빨강이고 첫 줄의 번호와 까닭을 적는다', () => {
    const check = toCheck({
      ...filled,
      lineErrors: [
        { lineNo: 4, reason: t.lines.qtyExceeds('191') },
        { lineNo: 6, reason: t.lines.qtyNotNumber },
      ],
    });

    expect(check).toMatchObject({ tone: 'error', canSubmit: false });
    expect(check.text).toBe(t.check.lineErrors(2));
    expect(check.items).toEqual([t.check.lineError(4, t.lines.qtyExceeds('191'))]);
  });

  it('다 적으면 등록할 수 있다 — 줄 수 · 수량 · 창고 › 위치 · 보류를 적는다', () => {
    expect(toCheck(filled)).toEqual({
      tone: 'ready',
      text: t.check.ready(1),
      items: ['120 EA', 'SYN-WH-3 › R-01-02', t.check.hold],
      canSubmit: true,
      isUncertain: false,
    });
  });

  it('불량창고가 아니면 노랑으로 알리되 막지 않는다', () => {
    const check = toCheck({ ...filled, warehouse: { code: 'SYN-WH-2', isDefect: false } });

    expect(check).toMatchObject({ tone: 'warning', canSubmit: true });
    expect(check.items).toContain(t.check.notDefect);
  });

  it('취소된 출하는 등록하지 않는다', () => {
    expect(toCheck({ ...filled, isCancelled: true })).toMatchObject({
      tone: 'error',
      text: t.target.cancelled,
      canSubmit: false,
    });
  });

  it('응답 없이 끝난 등록은 결과를 모르는 잠금이다', () => {
    const check = toCheck({ ...filled, writeError: { kind: 'network' } });

    expect(check.isUncertain).toBe(true);
    expect(check.canSubmit).toBe(false);
    expect(check.text).toBe(t.check.uncertain);
  });
});
