import { describe, expect, it } from 'vitest';

import {
  lastInspectionOf,
  lotRowsOf,
  requestJudgmentOf,
  type InspectionRequest,
  type InspectionResult,
} from './history-rows';

const base: InspectionRequest = {
  inspectionRequestId: 1,
  inspectionRequestNo: 'SYN-IR-1',
  inspectionTypeCode: 'OQC',
  targetTypeCode: 'SHIPMENT_REQUEST',
  targetId: 11,
  itemId: 7,
  targetQty: 100,
  uomId: 5,
  statusCode: 'IN_PROGRESS',
  requestedAt: '2026-12-07T01:00:00Z',
};

const resultOf = (id: number, inspectedAt: string, defectNames: string[] = []) => ({
  inspectionResultId: id,
  inspectionResultNo: `SYN-R-${String(id)}`,
  seqNo: id,
  confirmCycle: null,
  statusCode: 'CONFIRMED',
  overallJudgmentCode: null,
  inspectedQty: 0,
  acceptedQty: 0,
  rejectedQty: 0,
  heldQty: 0,
  defectNames,
  inspectedAt,
  inspectorName: `합성 검사자 ${String(id)}`,
  matchedLotIds: [],
  matchedLotNos: [],
  reinspectionReasonCode: null,
  reinspectionReasonName: null,
  versionNo: 1,
});

const lotOf = (lotId: number, pickStatusCode: 'PICKED' | 'REPLACED' = 'PICKED') => ({
  lotId,
  lotNo: `SYN-LOT-${String(lotId)}`,
  lotQty: 60,
  package: null,
  statusCode: 'NORMAL',
  goodsReceived: false,
  pickStatusCode,
});

const judgmentOf = (lotId: number, judgmentCode: string | null, resultId: number | null) => ({
  lotId,
  lotNo: `SYN-LOT-${String(lotId)}`,
  judgmentCode,
  resultId,
  resultSeqNo: resultId,
  superseded: [],
  reinspectionReasonCode: null,
  reinspectionReasonName: null,
});

describe('requestJudgmentOf', () => {
  it('확정한 종합 판정이 있으면 그것을 쓴다', () => {
    expect(requestJudgmentOf({ ...base, overallJudgmentCode: 'HELD' })).toBe('HELD');
  });

  it('확정 전이면 LOT 판정 수로 본다 — 불합격, 보류, 모두 합격 차례', () => {
    const summary = { notInspected: 0, accepted: 2, rejected: 0, held: 0 };

    expect(requestJudgmentOf({ ...base, lotJudgmentSummary: summary })).toBe('ACCEPTED');
    expect(requestJudgmentOf({ ...base, lotJudgmentSummary: { ...summary, held: 1 } })).toBe(
      'HELD',
    );
    expect(
      requestJudgmentOf({ ...base, lotJudgmentSummary: { ...summary, held: 1, rejected: 1 } }),
    ).toBe('REJECTED');
    expect(
      requestJudgmentOf({ ...base, lotJudgmentSummary: { ...summary, notInspected: 1 } }),
    ).toBeNull();
    expect(requestJudgmentOf(base)).toBeNull();
  });
});

describe('lotRowsOf', () => {
  it('출하 지시서 의뢰는 피킹 LOT 마다 한 줄 — 교체된 LOT 은 빼고, 판정을 낸 검사를 붙인다', () => {
    const rows = lotRowsOf(
      {
        ...base,
        lots: [lotOf(901), lotOf(902, 'REPLACED'), lotOf(903), lotOf(904)],
        lotJudgments: [
          judgmentOf(901, 'ACCEPTED', 1),
          judgmentOf(903, 'REJECTED', 2),
          judgmentOf(904, null, null),
        ],
        results: [
          resultOf(1, '2026-12-08T01:00:00Z'),
          resultOf(2, '2026-12-08T02:00:00Z', ['합성 불량']),
        ],
      },
      [],
    );

    expect(rows.map((row) => [row.no, row.lotNo, row.judgment])).toEqual([
      [1, 'SYN-LOT-901', 'ACCEPTED'],
      [2, 'SYN-LOT-903', 'REJECTED'],
      [3, 'SYN-LOT-904', null],
    ]);
    expect(rows[1]?.defects).toEqual(['합성 불량']);
    expect(rows[1]?.inspectorName).toBe('합성 검사자 2');
    expect(rows[2]?.inspectedAt).toBeNull();
    expect(lastInspectionOf(rows)).toEqual({
      inspectedAt: '2026-12-08T02:00:00Z',
      inspectorName: '합성 검사자 2',
    });
  });

  it('옛 의뢰는 검사 회차마다 한 줄 — 회차 차례', () => {
    const round = (id: number, inspectionRound: number): InspectionResult => ({
      inspectionResultId: id,
      inspectionResultNo: `SYN-R-${String(id)}`,
      inspectionRequestId: 1,
      inspectionRound,
      inspectedQty: 40,
      acceptedQty: 40,
      rejectedQty: 0,
      heldQty: 0,
      uomId: 5,
      overallJudgmentCode: inspectionRound === 1 ? 'HELD' : 'ACCEPTED',
      inspectorId: 1,
      inspectedAt: `2026-12-08T0${String(inspectionRound)}:00:00Z`,
      statusCode: 'CONFIRMED',
      lotNo: 'SYN-LOT-7',
      defects: [],
      removedQty: 0,
      defectLot: null,
      refills: [],
    });

    const rows = lotRowsOf({ ...base, targetTypeCode: 'LOT', lotId: 7 }, [
      round(22, 2),
      round(21, 1),
    ]);

    expect(rows.map((row) => [row.no, row.judgment, row.qty])).toEqual([
      [1, 'HELD', 40],
      [2, 'ACCEPTED', 40],
    ]);
  });

  it('검사한 줄이 없으면 마지막 검사가 없다', () => {
    expect(lastInspectionOf(lotRowsOf(undefined, []))).toBeNull();
  });
});
