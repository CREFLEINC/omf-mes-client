import { describe, expect, it } from 'vitest';

import {
  blindCountLineResponse,
  countLineResponse,
  countResponse,
  summaryResponse,
} from './fixtures';
import {
  describeBlindCount,
  toCountDetailView,
  toCountLineView,
  toCountSummaryView,
  toCountView,
} from './types';

describe('toCountView', () => {
  it('실사 헤더의 값을 그대로 옮긴다', () => {
    const view = toCountView(countResponse());

    expect(view).toEqual({
      inventoryCountId: 9001,
      inventoryCountNo: 'IC-2026-900011',
      countTypeCode: 'SAMPLE_COUNT_TYPE_A',
      warehouseId: 9101,
      plannedDate: '2026-08-06',
      blindCount: false,
      statusCode: 'SAMPLE_COUNT_STATUS_A',
    });
  });

  it('블라인드가 참인 실사도 그대로 옮긴다', () => {
    expect(toCountView(countResponse({ blindCount: true })).blindCount).toBe(true);
  });

  it('상태 코드를 바꾸지 않고 그대로 옮긴다', () => {
    const view = toCountView(countResponse({ statusCode: 'SAMPLE_COUNT_STATUS_Z' }));

    expect(view.statusCode).toBe('SAMPLE_COUNT_STATUS_Z');
  });
});

describe('toCountSummaryView', () => {
  it('요약 네 건수를 그대로 옮긴다', () => {
    const view = toCountSummaryView(summaryResponse());

    expect(view).toEqual({
      plannedCount: 40,
      countedCount: 25,
      uncountedCount: 15,
      varianceCount: 6,
      closable: false,
      closeBlockedReasonCode: 'COUNT_REMAINING',
    });
  });

  it('0인 건수도 그대로 옮긴다', () => {
    const view = toCountSummaryView(
      summaryResponse({ plannedCount: 0, countedCount: 0, uncountedCount: 0, varianceCount: 0 }),
    );

    expect(view).toEqual({
      plannedCount: 0,
      countedCount: 0,
      uncountedCount: 0,
      varianceCount: 0,
      closable: false,
      closeBlockedReasonCode: 'COUNT_REMAINING',
    });
  });
});

describe('toCountDetailView', () => {
  it('헤더와 요약을 함께 옮긴다', () => {
    const view = toCountDetailView({
      inventoryCount: countResponse(),
      summary: summaryResponse(),
    });

    expect(view.count.inventoryCountNo).toBe('IC-2026-900011');
    expect(view.summary.uncountedCount).toBe(15);
  });
});

describe('toCountLineView', () => {
  it('라인의 값을 옮기고 없는 선택 필드를 null로 모은다', () => {
    const view = toCountLineView(countLineResponse());

    expect(view).toEqual({
      inventoryCountLineId: 9401,
      lineNo: 1,
      locationId: 9701,
      itemId: 9301,
      lotId: 9601,
      systemQty: 100,
      counted: true,
      countedQty: 98,
      varianceQty: -2,
      uomId: 9501,
      varianceReasonCode: 'SAMPLE_VARIANCE_REASON_A',
    });
  });

  it('자재 LOT이 없는 라인은 null로 옮긴다', () => {
    expect(toCountLineView(countLineResponse({ lotId: null })).lotId).toBeNull();
  });

  it('차이 사유가 없는 라인은 null로 옮긴다', () => {
    expect(
      toCountLineView(countLineResponse({ varianceReasonCode: null })).varianceReasonCode,
    ).toBeNull();
  });

  it('블라인드 응답의 장부 수량을 보이지 않음(null)으로 읽는다', () => {
    const view = toCountLineView(blindCountLineResponse());

    expect(view.systemQty).toBeNull();
  });

  it('미실사 줄(counted=false)의 차이 수량을 보이지 않음(null)으로 읽는다', () => {
    const view = toCountLineView(
      countLineResponse({ counted: false, countedQty: 0, varianceQty: 0 }),
    );

    expect(view.varianceQty).toBeNull();
  });

  it('실사한 줄은 블라인드 응답이라도 차이 수량을 그대로 옮긴다', () => {
    const view = toCountLineView(blindCountLineResponse());

    expect(view.systemQty).toBeNull();
    expect(view.varianceQty).toBe(-2);
  });

  it('장부·차이 수량이 0이면 0으로 읽는다', () => {
    const view = toCountLineView(
      countLineResponse({ systemQty: 0, varianceQty: 0, countedQty: 0 }),
    );

    expect(view.systemQty).toBe(0);
    expect(view.varianceQty).toBe(0);
    expect(view.countedQty).toBe(0);
  });

  it('카운트 시각·담당자를 화면 타입에 담지 않는다', () => {
    const view = toCountLineView(countLineResponse());

    expect(Object.keys(view)).not.toContain('countedAt');
    expect(Object.keys(view)).not.toContain('countedBy');
    expect(Object.keys(view)).toContain('countedQty');
  });
});

describe('describeBlindCount', () => {
  it('참·거짓을 읽히는 말로 옮긴다', () => {
    expect(describeBlindCount(true)).toBe('예');
    expect(describeBlindCount(false)).toBe('아니오');
  });
});
