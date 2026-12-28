import { messages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import {
  adjustmentDetailBody,
  adjustmentSummaryBody,
  countResponse,
  countVarianceLineResponse,
  postedAdjustmentBody,
} from './fixtures';
import {
  emptyHeaderDraft,
  formatDateTime,
  toAdjustmentDetailView,
  toAdjustmentLineView,
  toAdjustmentSummaryView,
  isHeaderEdited,
  readableName,
  toCountOptionView,
  toCountVarianceLineView,
  toCreatedAdjustmentResult,
  toCreatedAdjustmentView,
  toPostedAdjustmentView,
} from './types';

describe('toCountOptionView', () => {
  it('선택칸이 쓰는 값만 옮긴다', () => {
    expect(toCountOptionView(countResponse())).toEqual({
      inventoryCountId: 9101,
      inventoryCountNo: 'SAMPLE-IC-9101',
      warehouseId: 9201,
      plannedDate: '2026-08-17',
    });
  });

  it('실사가 정한 창고를 옮긴다', () => {
    expect(toCountOptionView(countResponse({ warehouseId: 9202 })).warehouseId).toBe(9202);
  });

  it('상태 코드를 담지 않는다', () => {
    expect(toCountOptionView(countResponse())).not.toHaveProperty('statusCode');
  });
});

describe('toCountVarianceLineView', () => {
  it('세 열의 값이 전부 계약에서 온다', () => {
    const view = toCountVarianceLineView(
      countVarianceLineResponse({ systemQty: 100, countedQty: 98, varianceQty: -2 }),
    );

    expect(view.systemQty).toBe(100);
    expect(view.varianceQty).toBe(-2);
  });

  it('실물 수량을 담지 않는다 — 파생으로만 낸다', () => {
    expect(toCountVarianceLineView(countVarianceLineResponse())).not.toHaveProperty('countedQty');
  });

  it('전산에 없던 재고만 새로 발견한 재고로 본다', () => {
    const found = (countedQty: number, varianceQty: number) =>
      toCountVarianceLineView(countVarianceLineResponse({ countedQty, varianceQty })).isFoundStock;

    expect(found(5, 5)).toBe(true);
    expect(found(98, -2)).toBe(false);
    expect(found(0, 0)).toBe(false);
  });

  it('LOT이 없는 줄은 비운 채로 옮긴다', () => {
    expect(toCountVarianceLineView(countVarianceLineResponse({ lotId: null })).lotId).toBeNull();
  });

  it('실사에서 적은 사유를 옮긴다 — 읽기 전용 표기의 원천이다', () => {
    expect(
      toCountVarianceLineView(countVarianceLineResponse({ varianceReasonCode: 'SAMPLE_VR_A' }))
        .varianceReasonCode,
    ).toBe('SAMPLE_VR_A');
  });

  it('사유가 없으면 비운 채로 옮긴다', () => {
    expect(
      toCountVarianceLineView(countVarianceLineResponse({ varianceReasonCode: null }))
        .varianceReasonCode,
    ).toBeNull();
  });

  it('장부가 없이 오면 비운 채로 옮긴다 — 값을 지어내지 않는다', () => {
    const blind = countVarianceLineResponse();

    delete (blind as { systemQty?: number }).systemQty;

    expect(toCountVarianceLineView(blind).systemQty).toBeNull();
  });

  it('장부가 오면 그 값을 옮긴다', () => {
    expect(toCountVarianceLineView(countVarianceLineResponse({ systemQty: 100 })).systemQty).toBe(
      100,
    );
  });
});

describe('emptyHeaderDraft · isHeaderEdited', () => {
  it('ERP 송신은 켠 채로 시작한다', () => {
    expect(emptyHeaderDraft()).toEqual({ reasonCode: '', sendToErp: true });
  });

  it('아무것도 고르지 않았으면 버릴 것이 없다', () => {
    expect(isHeaderEdited(emptyHeaderDraft())).toBe(false);
  });

  it('사유를 고르면 버릴 것이 생긴다', () => {
    expect(isHeaderEdited({ reasonCode: 'SAMPLE_AR_A', sendToErp: true })).toBe(true);
  });

  it('ERP 송신을 끄면 버릴 것이 생긴다', () => {
    expect(isHeaderEdited({ reasonCode: '', sendToErp: false })).toBe(true);
  });
});

describe('toCreatedAdjustmentView', () => {
  it('전표번호와 등록 시점의 상태를 옮긴다', () => {
    const view = toCreatedAdjustmentView(adjustmentDetailBody());

    expect(view.inventoryAdjustmentNo).toBe('SAMPLE-IA-9301');
    expect(view.statusCode).toBe('SAMPLE_IA_STATUS_A');
  });

  it('서버가 되돌려 준 줄 수를 센다', () => {
    expect(toCreatedAdjustmentView(adjustmentDetailBody({ lineCount: 3 })).lineCount).toBe(3);
  });

  it('내부 번호를 담지 않는다', () => {
    const view = toCreatedAdjustmentView(adjustmentDetailBody());

    expect(view.inventoryAdjustmentNo).toBe('SAMPLE-IA-9301');
    expect(view).not.toHaveProperty('inventoryAdjustmentId');
  });

  it.each([
    [true, true],
    [false, false],
  ])('ERP 적재 여부 %o를 그대로 옮긴다', (queued, expected) => {
    expect(
      toCreatedAdjustmentView(adjustmentDetailBody({ erpMessageQueued: queued })).erpMessageQueued,
    ).toBe(expected);
  });

  it('ERP 적재 여부가 오지 않으면 비운 채로 옮긴다 — 거짓으로 접지 않는다', () => {
    expect(
      toCreatedAdjustmentView(adjustmentDetailBody({ erpMessageQueued: null })).erpMessageQueued,
    ).toBeNull();
  });
});

describe('toCreatedAdjustmentResult', () => {
  it('내부 번호와 표시 타입을 갈라 낸다', () => {
    const result = toCreatedAdjustmentResult(adjustmentDetailBody());

    expect(result.inventoryAdjustmentId).toBe(9301);
    expect(result.created.inventoryAdjustmentNo).toBe('SAMPLE-IA-9301');
  });

  it('표시 타입에는 내부 번호가 없다', () => {
    const result = toCreatedAdjustmentResult(adjustmentDetailBody());

    expect(result.created).not.toHaveProperty('inventoryAdjustmentId');
  });

  it('응답에 승인 요청 번호가 실려 와도 옮기지 않는다', () => {
    const result = toCreatedAdjustmentResult(
      adjustmentDetailBody({ approvalRequestId: 9801, adjustedAt: '2026-08-18T09:12:00+09:00' }),
    );

    expect(result.inventoryAdjustmentId).toBe(9301);
    expect(result.created).not.toHaveProperty('approvalRequestId');
    expect(result.created).not.toHaveProperty('adjustedAt');
  });
});

describe('toPostedAdjustmentView', () => {
  it('전기 시각과 상태 코드를 그대로 옮긴다', () => {
    expect(toPostedAdjustmentView(postedAdjustmentBody())).toEqual({
      adjustedAt: '2026-08-18T14:05:00+09:00',
      statusCode: 'SAMPLE_IA_STATUS_B',
    });
  });

  it('전기 시각이 실려 오지 않으면 값의 없음으로 옮긴다', () => {
    expect(
      toPostedAdjustmentView(postedAdjustmentBody({ adjustedAt: null })).adjustedAt,
    ).toBeNull();
  });

  it('전표번호와 승인 요청 번호를 옮기지 않는다', () => {
    const posted = toPostedAdjustmentView(
      postedAdjustmentBody({ inventoryAdjustmentNo: 'SAMPLE-IA-9999', approvalRequestId: 9801 }),
    );

    expect(posted.statusCode).toBe('SAMPLE_IA_STATUS_B');
    expect(posted).not.toHaveProperty('inventoryAdjustmentNo');
    expect(posted).not.toHaveProperty('approvalRequestId');
  });
});

describe('readableName', () => {
  it('이름이 있으면 그대로 낸다', () => {
    expect(readableName('합성 상신자 가', messages.stockAdjust.values.unknown)).toBe(
      '합성 상신자 가',
    );
  });

  it.each(['', '   '])('이름이 %j이면 그 사실을 적는다 — 번호를 대신 내지 않는다', (raw) => {
    expect(readableName(raw, messages.stockAdjust.values.unknown)).toBe(
      messages.stockAdjust.values.unknown,
    );
  });

  it('이름 가운데 공백을 줄이지 않는다', () => {
    expect(readableName('합성  상신자', messages.stockAdjust.values.unknown)).toBe('합성  상신자');
  });
});

describe('formatDateTime', () => {
  it('날짜와 분까지만 공장 시각(UTC+7)으로 낸다', () => {
    expect(formatDateTime('2026-08-18T14:35:00+09:00')).toBe('2026-08-18 12:35');
  });

  it('같은 순간이면 다른 offset이 와도 같은 공장 시각을 낸다', () => {
    expect(formatDateTime('2026-08-18T07:35:00Z')).toBe('2026-08-18 14:35');
    expect(formatDateTime('2026-08-18T16:35:00+09:00')).toBe('2026-08-18 14:35');
  });

  it('다른 순간이면 다른 시각을 낸다', () => {
    expect(formatDateTime('2026-08-18T14:35:00Z')).toBe('2026-08-18 21:35');
  });

  it('알아보지 못하는 값은 원문 그대로 낸다', () => {
    expect(formatDateTime('알 수 없는 값')).toBe('알 수 없는 값');
  });
});

describe('toAdjustmentSummaryView', () => {
  it('서버가 준 값을 그대로 옮긴다', () => {
    expect(
      toAdjustmentSummaryView(
        adjustmentSummaryBody({
          inventoryCountId: 9101,
          adjustedAt: '2026-08-18T14:05:00+09:00',
          erpMessageQueued: true,
        }),
      ),
    ).toEqual({
      inventoryAdjustmentId: 9301,
      inventoryAdjustmentNo: 'SAMPLE-IA-9301',
      inventoryCountId: 9101,
      reasonCode: 'SAMPLE_AR_A',
      statusCode: 'SAMPLE_IA_STATUS_A',
      adjustedAt: '2026-08-18T14:05:00+09:00',
      erpMessageQueued: true,
    });
  });

  it('없이 오는 세 값을 한 자리에서 갈라 둔다', () => {
    expect(toAdjustmentSummaryView(adjustmentSummaryBody())).toMatchObject({
      inventoryCountId: null,
      adjustedAt: null,
      erpMessageQueued: null,
    });
  });

  it('ERP 적재의 거짓과 없음을 가른다', () => {
    expect(
      toAdjustmentSummaryView(adjustmentSummaryBody({ erpMessageQueued: false })),
    ).toMatchObject({ erpMessageQueued: false });
  });
});

describe('toAdjustmentLineView', () => {
  it('줄번호와 수량을 서버가 준 값 그대로 옮긴다', () => {
    const [line] = adjustmentDetailBody().lines;

    expect(line === undefined ? null : toAdjustmentLineView(line)).toEqual({
      inventoryAdjustmentLineId: 9311,
      lineNo: 1,
      itemId: 9501,
      lotId: 9701,
      uomId: 9601,
      adjustmentQty: -20,
    });
  });

  it('위치와 라인 사유를 담지 않는다', () => {
    const [line] = adjustmentDetailBody().lines;
    const view = line === undefined ? {} : toAdjustmentLineView(line);

    expect(Object.keys(view)).toEqual([
      'inventoryAdjustmentLineId',
      'lineNo',
      'itemId',
      'lotId',
      'uomId',
      'adjustmentQty',
    ]);
  });

  it('LOT이 없이 오면 없는 것으로 든다', () => {
    const [line] = adjustmentDetailBody().lines;
    const withoutLot = line === undefined ? undefined : { ...line, lotId: null };

    expect(withoutLot === undefined ? null : toAdjustmentLineView(withoutLot).lotId).toBeNull();
  });
});

describe('toAdjustmentDetailView', () => {
  it('머리와 라인을 한 번에 옮긴다', () => {
    const view = toAdjustmentDetailView(adjustmentDetailBody({ lineCount: 3 }));

    expect(view.summary.inventoryAdjustmentNo).toBe('SAMPLE-IA-9301');
    expect(view.lines.map((line) => line.lineNo)).toEqual([1, 2, 3]);
  });
});
