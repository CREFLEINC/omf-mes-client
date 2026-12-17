import { describe, expect, it } from 'vitest';

import {
  defaultMatchOf,
  isJudgedOpen,
  isShipmentOqc,
  lotOverviewOf,
  overviewOfViews,
  pickedLotViewsOf,
  toShipmentResultBody,
  toShipmentResultUpdateBody,
} from './shipment-oqc';
import { shipmentOqcRequest, shipmentLot, shipmentResult } from './shipment-oqc-fixtures';

describe('출하 OQC 새 흐름 판별', () => {
  it('Q4 대상이 출하 지시서이고 LOT 이 없는 의뢰만 새 흐름이다', () => {
    expect(isShipmentOqc({ targetTypeCode: 'SHIPMENT_REQUEST', lotId: undefined })).toBe(true);
    expect(isShipmentOqc({ targetTypeCode: 'SHIPMENT_REQUEST', lotId: null })).toBe(true);
    expect(isShipmentOqc({ targetTypeCode: 'SHIPMENT_REQUEST', lotId: 5101 })).toBe(false);
    expect(isShipmentOqc({ targetTypeCode: 'LOT', lotId: undefined })).toBe(false);
  });
});

describe('피킹 LOT 판정 — LOT 마다 그 LOT 을 매칭한 마지막 결과', () => {
  it('US3-2 LOT1·2 합격, LOT3 불합격, LOT4 미검사', () => {
    const { active } = pickedLotViewsOf(shipmentOqcRequest());

    expect(active.map((view) => [view.lot.lotNo, view.judgmentCode, view.appliedSeqNo])).toEqual([
      ['P2611-0001', 'ACCEPTED', 1],
      ['P2611-0002', 'ACCEPTED', 1],
      ['P2611-0003', 'REJECTED', 2],
      ['P2611-0004', 'NOT_INSPECTED', null],
    ]);
  });

  it('US3-5 교체된 LOT 은 판정 대상에서 빠지고 이력으로만 남는다', () => {
    const request = shipmentOqcRequest({
      lots: [
        shipmentLot(7001, 'P2611-0001', 40),
        shipmentLot(7003, 'P2611-0003', 30, 'REPLACED'),
        shipmentLot(7004, 'P2611-0004', 30),
      ],
    });
    const { active, replaced } = pickedLotViewsOf(request);

    expect(active.map((view) => view.lot.lotNo)).toEqual(['P2611-0001', 'P2611-0004']);
    expect(replaced.map((lot) => lot.lotNo)).toEqual(['P2611-0003']);
  });

  it('Q16 생략으로 닫힌 의뢰의 LOT 은 생략(통과)이다', () => {
    const request = shipmentOqcRequest({
      statusCode: 'SKIPPED',
      results: [],
      lotJudgments: [],
    });

    expect(pickedLotViewsOf(request).active.every((view) => view.judgmentCode === 'SKIPPED')).toBe(
      true,
    );
    expect(overviewOfViews(request.statusCode, pickedLotViewsOf(request).active)).toEqual({
      kind: 'skipped',
    });
  });

  it('새 결과를 열면 미검사 LOT 만 미리 고른다', () => {
    expect(defaultMatchOf(pickedLotViewsOf(shipmentOqcRequest()).active)).toEqual([7004]);
  });

  it('생산 창고 OQC 로 미리 합격한 LOT 은 합격이고 미리 고르지 않는다', () => {
    const base = shipmentOqcRequest();
    const request = shipmentOqcRequest({
      lotJudgments: (base.lotJudgments ?? []).map((each) =>
        each.lotId === 7004
          ? {
              ...each,
              judgmentCode: 'ACCEPTED',
              resultId: 9901,
              resultSeqNo: null,
              sourceCode: 'LOT' as const,
            }
          : each,
      ),
    });
    const { active } = pickedLotViewsOf(request);
    const preAccepted = active.find((view) => view.lot.lotId === 7004);

    expect(preAccepted).toMatchObject({
      judgmentCode: 'ACCEPTED',
      appliedSeqNo: null,
      acceptedByLotOqc: true,
    });
    expect(active.filter((view) => view.acceptedByLotOqc)).toHaveLength(1);
    expect(defaultMatchOf(active)).toEqual([]);
    expect(overviewOfViews(request.statusCode, active)).toEqual({ kind: 'rejected', count: 1 });
  });
});

describe('LOT 판정 요약 — 목록 칩', () => {
  it('Q4 불합격이 있으면 「불합격 n」이 먼저다', () => {
    expect(
      lotOverviewOf({
        statusCode: 'IN_PROGRESS',
        pickedLotCount: 3,
        lotJudgmentSummary: { notInspected: 1, accepted: 1, rejected: 1, held: 0 },
      }),
    ).toEqual({ kind: 'rejected', count: 1 });
  });

  it('미검사 · 모두 합격 · 피킹 LOT 없음 · 생략', () => {
    expect(
      lotOverviewOf({
        statusCode: 'IN_PROGRESS',
        pickedLotCount: 3,
        lotJudgmentSummary: { notInspected: 1, accepted: 2, rejected: 0, held: 0 },
      }),
    ).toEqual({ kind: 'notInspected', count: 1 });
    expect(
      lotOverviewOf({
        statusCode: 'IN_PROGRESS',
        pickedLotCount: 2,
        lotJudgmentSummary: { notInspected: 0, accepted: 2, rejected: 0, held: 0 },
      }),
    ).toEqual({ kind: 'allAccepted' });
    expect(
      lotOverviewOf({
        statusCode: 'REQUESTED',
        pickedLotCount: 0,
        lotJudgmentSummary: { notInspected: 0, accepted: 0, rejected: 0, held: 0 },
      }),
    ).toEqual({ kind: 'none' });
    expect(lotOverviewOf({ statusCode: 'SKIPPED', pickedLotCount: 1 })).toEqual({
      kind: 'skipped',
    });
  });

  it('옛 흐름 줄(요약 없음)은 칩이 없다', () => {
    expect(lotOverviewOf({ statusCode: 'REQUESTED' })).toBeNull();
  });

  it('POP 판정 완료 탭 — 열린 의뢰의 피킹 LOT 이 모두 판정을 가지면 판정 완료다', () => {
    const summary = { notInspected: 0, accepted: 2, rejected: 1, held: 0 };
    expect(
      isJudgedOpen({ statusCode: 'IN_PROGRESS', pickedLotCount: 3, lotJudgmentSummary: summary }),
    ).toBe(true);
    expect(
      isJudgedOpen({
        statusCode: 'IN_PROGRESS',
        pickedLotCount: 3,
        lotJudgmentSummary: { ...summary, notInspected: 1 },
      }),
    ).toBe(false);
    expect(
      isJudgedOpen({
        statusCode: 'REQUESTED',
        pickedLotCount: 0,
        lotJudgmentSummary: { notInspected: 0, accepted: 0, rejected: 0, held: 0 },
      }),
    ).toBe(false);
  });
});

describe('결과 저장 몸통', () => {
  it('US3-4 판정 · 매칭만 싣고 작성중으로 보낸다(수량은 서버가 채운다)', () => {
    const body = toShipmentResultBody({
      inspectionRequestId: 4201,
      uomId: 10,
      judgmentCode: 'ACCEPTED',
      matchedLotIds: [7004],
      reinspectionReasonCode: null,
      inspectedAt: '2026-11-18T03:00:00.000Z',
      serials: [],
    });

    expect(body).toEqual({
      inspectionRequestId: 4201,
      inspectedQty: 0,
      acceptedQty: 0,
      rejectedQty: 0,
      heldQty: 0,
      uomId: 10,
      overallJudgmentCode: 'ACCEPTED',
      inspectedAt: '2026-11-18T03:00:00.000Z',
      statusCode: 'DRAFT',
      matchedLotIds: [7004],
    });
  });

  it('불합격 사유는 더할 때 있을 때만, 고칠 때는 실으면 통째로 바꾼다(빈 배열 = 지움 · 서버 #1280)', () => {
    const defects = [{ defectCodeId: 101, defectQty: 2, defectDescription: '윗면' }];
    const base = {
      judgmentCode: 'REJECTED',
      matchedLotIds: [7004],
      reinspectionReasonCode: null,
      inspectedAt: '2026-11-18T03:00:00.000Z',
    };
    expect(
      toShipmentResultBody({ ...base, inspectionRequestId: 4201, uomId: 10, serials: [], defects })
        .defects,
    ).toEqual(defects);
    expect(
      toShipmentResultBody({
        ...base,
        inspectionRequestId: 4201,
        uomId: 10,
        serials: [],
        defects: [],
      }),
    ).not.toHaveProperty('defects');
    expect(toShipmentResultUpdateBody({ ...base, defects: [] }).defects).toEqual([]);
    expect(toShipmentResultUpdateBody({ ...base, judgmentCode: 'ACCEPTED' })).not.toHaveProperty(
      'defects',
    );
  });

  it('US3-3 재검 사유 · 시리얼은 있을 때만 싣는다', () => {
    const body = toShipmentResultBody({
      inspectionRequestId: 4201,
      uomId: 10,
      judgmentCode: 'ACCEPTED',
      matchedLotIds: [7003],
      reinspectionReasonCode: 'RECHECK',
      inspectedAt: '2026-11-18T03:00:00.000Z',
      serials: [{ serialNumberId: 1, judgmentCode: 'OK' }],
    });

    expect(body.reinspectionReasonCode).toBe('RECHECK');
    expect(body.serials).toEqual([{ serialNumberId: 1, judgmentCode: 'OK' }]);
  });

  it('FR-009·T052 검사 항목 측정치를 싣는다 — 더할 때는 있을 때만, 고칠 때는 실으면 통째로 바꾼다(빈 배열 포함)', () => {
    const measured = [
      {
        inspectionItemSpecId: 31,
        sampleNo: 1,
        judgmentCode: 'ACCEPTED',
        measuredAt: '2026-11-18T03:00:00.000Z',
        numericValue: 1.5,
      },
    ];
    const created = toShipmentResultBody({
      inspectionRequestId: 4201,
      uomId: 10,
      judgmentCode: 'ACCEPTED',
      matchedLotIds: [7004],
      reinspectionReasonCode: null,
      inspectedAt: '2026-11-18T03:00:00.000Z',
      serials: [],
      measurements: measured,
    });
    expect(created.measurements).toEqual(measured);
    expect(
      toShipmentResultBody({
        inspectionRequestId: 4201,
        uomId: 10,
        judgmentCode: 'ACCEPTED',
        matchedLotIds: [7004],
        reinspectionReasonCode: null,
        inspectedAt: '2026-11-18T03:00:00.000Z',
        serials: [],
        measurements: [],
      }),
    ).not.toHaveProperty('measurements');
    expect(
      toShipmentResultUpdateBody({
        judgmentCode: 'ACCEPTED',
        matchedLotIds: [7004],
        reinspectionReasonCode: null,
        measurements: [],
        inspectedAt: '2026-11-24T09:30:00+07:00',
      }),
    ).toEqual({
      overallJudgmentCode: 'ACCEPTED',
      matchedLotIds: [7004],
      measurements: [],
      inspectedAt: '2026-11-24T09:30:00+07:00',
    });
  });

  it('고침은 매칭 · 판정 · 사유 · 검사일시를 보낸다 — 관리웹 서랍이 검사일시를 고칠 수 있다(#356)', () => {
    expect(
      toShipmentResultUpdateBody({
        judgmentCode: 'REJECTED',
        matchedLotIds: [7001, 7002],
        reinspectionReasonCode: null,
        inspectedAt: '2026-11-24T09:30:00+07:00',
      }),
    ).toEqual({
      overallJudgmentCode: 'REJECTED',
      matchedLotIds: [7001, 7002],
      inspectedAt: '2026-11-24T09:30:00+07:00',
    });
    expect(shipmentResult(1, 'ACCEPTED', [7001]).statusCode).toBe('DRAFT');
  });
});
