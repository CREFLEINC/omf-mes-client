import type {
  ApiError,
  InspectionRequestEventForward,
  InspectionResultSummaryForward,
} from '@omf-mes/api-client';
import { messages, vi as viMessages } from '@omf-mes/i18n';
import { describe, expect, it } from 'vitest';

import { eventEssentialOf } from './inbound-history';
import { isOverride, lotJudgmentsOf, overriddenLotsOf, splitRuleErrors } from './lot-judgment';

/**
 * 005 판정 규칙 변경(T135 · 2026-11-12 · FR-021 · FR-023 · FR-023a) — 화면이 미리 계산하는 몫. 지어낸 값만 쓴다.
 */

const lot = (lotId: number) => ({
  lotId,
  lotNo: `TST-ITEM|1000|991111|TS01|${String(lotId).padStart(4, '0')}`,
  lotQty: 1000,
  package: null,
  statusCode: 'INSPECTION_PENDING',
  goodsReceived: false,
});

const result = (
  seqNo: number,
  judgment: string | null,
  matchedLotIds: number[],
): InspectionResultSummaryForward => ({
  inspectionResultId: 700 + seqNo,
  inspectionResultNo: `TST-IR-${String(seqNo)}`,
  seqNo,
  overallJudgmentCode: judgment,
  inspectedQty: 200,
  rejectedQty: 0,
  defectNames: [],
  matchedLotIds,
  inspectorName: null,
  inspectedAt: '2099-11-11T01:00:00Z',
  statusCode: 'DRAFT',
  confirmCycle: null,
  acceptedQty: 0,
  heldQty: 0,
  matchedLotNos: [],
  reinspectionReasonCode: null,
  reinspectionReasonName: null,
  versionNo: 1,
});

describe('판정 규칙 — 재검 사유가 필요한가(FR-023a)', () => {
  it('불합격 → 보류 · 합격, 보류 → 합격만 덮기다', () => {
    expect(isOverride('REJECTED', 'HELD')).toBe(true);
    expect(isOverride('REJECTED', 'ACCEPTED')).toBe(true);
    expect(isOverride('HELD', 'ACCEPTED')).toBe(true);
    expect(isOverride('HELD', 'REJECTED')).toBe(false);
    expect(isOverride('ACCEPTED', 'REJECTED')).toBe(false);
    expect(isOverride('REJECTED', 'REJECTED')).toBe(false);
    expect(isOverride('REJECTED', null)).toBe(false);
  });

  it('US3-8 새 결과는 매칭 LOT 마다 그 LOT 의 마지막 결과와 견준다', () => {
    const results = [result(1, 'REJECTED', [1, 2]), result(2, 'ACCEPTED', [1])];
    const of = (matchedLotIds: number[], judgmentCode: string) =>
      overriddenLotsOf({ results, editingResultId: null, seqNo: 3, matchedLotIds, judgmentCode });

    expect(of([1, 2], 'ACCEPTED')).toEqual([
      { lotId: 2, previousSeqNo: 1, previousJudgmentCode: 'REJECTED' },
    ]);
    expect(of([1], 'ACCEPTED')).toEqual([]);
    expect(of([1, 2], 'REJECTED')).toEqual([]);
  });

  it('결과 수정은 그 결과를 빼고, 그 결과 순번보다 앞선 결과와 견준다(순번은 고쳐도 바뀌지 않는다)', () => {
    const results = [
      result(1, 'HELD', [1]),
      result(2, 'ACCEPTED', [1]),
      result(3, 'REJECTED', [1]),
    ];

    expect(
      overriddenLotsOf({
        results,
        editingResultId: 702,
        seqNo: 2,
        matchedLotIds: [1],
        judgmentCode: 'ACCEPTED',
      }),
    ).toEqual([{ lotId: 1, previousSeqNo: 1, previousJudgmentCode: 'HELD' }]);
  });

  it('판정을 아직 고르지 않았으면 묻지 않는다', () => {
    expect(
      overriddenLotsOf({
        results: [result(1, 'REJECTED', [1])],
        editingResultId: null,
        seqNo: 2,
        matchedLotIds: [1],
        judgmentCode: null,
      }),
    ).toEqual([]);
  });
});

describe('판정 규칙 — 자재 관리 LOT 별 판정(FR-023)', () => {
  const lots = [lot(1), lot(2), lot(3)];

  it('US3-8 LOT 마다 매칭한 결과 중 순번이 가장 큰 결과, 대체된 앞 결과를 남긴다, 매칭 없는 LOT 은 뺀다', () => {
    const judged = lotJudgmentsOf({
      lots,
      results: [result(2, 'ACCEPTED', [1]), result(1, 'REJECTED', [1, 2])],
    });

    expect(judged.map((each) => [each.lotId, each.judgmentCode, each.resultSeqNo])).toEqual([
      [1, 'ACCEPTED', 2],
      [2, 'REJECTED', 1],
    ]);
    expect(judged[0]?.superseded).toEqual([
      { resultId: 701, resultSeqNo: 1, judgmentCode: 'REJECTED' },
    ]);
  });

  it('US3-10 결과 3을 지우면 LOT 1 은 결과 2(합격), LOT 2 는 결과 1(불합격)로 다시 판정된다', () => {
    const before = [
      result(1, 'REJECTED', [1, 2]),
      result(2, 'ACCEPTED', [1]),
      result(3, 'ACCEPTED', [1, 2]),
    ];
    const codes = (results: InspectionResultSummaryForward[]) =>
      lotJudgmentsOf({ lots, results }).map((each) => [each.lotId, each.judgmentCode]);

    expect(codes(before)).toEqual([
      [1, 'ACCEPTED'],
      [2, 'ACCEPTED'],
    ]);
    expect(codes(before.slice(0, 2))).toEqual([
      [1, 'ACCEPTED'],
      [2, 'REJECTED'],
    ]);
  });

  it('서버 lotJudgments 가 있으면 그것을 LOT 표 순서로 쓴다', () => {
    const judged = lotJudgmentsOf({
      lots,
      results: [],
      lotJudgments: [
        {
          lotId: 3,
          lotNo: lot(3).lotNo,
          judgmentCode: 'HELD',
          resultId: 1,
          resultSeqNo: 1,
          superseded: [],
          reinspectionReasonCode: null,
          reinspectionReasonName: null,
        },
        {
          lotId: 1,
          lotNo: lot(1).lotNo,
          judgmentCode: 'HELD',
          resultId: 1,
          resultSeqNo: 1,
          superseded: [],
          reinspectionReasonCode: null,
          reinspectionReasonName: null,
        },
      ],
    });

    expect(judged.map((each) => each.lotId)).toEqual([1, 3]);
  });
});

describe('판정 규칙의 서버 400 코드', () => {
  it('US3-4 · US3-9 MATCHED_LOT_REQUIRED · REINSPECTION_REASON_REQUIRED 는 떼어 제 문구로, 나머지는 저장 오류 띠로', () => {
    const error: ApiError = {
      kind: 'validation',
      status: 400,
      errors: [
        { code: 'MATCHED_LOT_REQUIRED', message: 'server text', field: 'matchedLotIds' },
        { code: 'REINSPECTION_REASON_REQUIRED', message: 'server text' },
        { code: 'OTHER', message: '다른 오류' },
      ],
    } as ApiError;

    const split = splitRuleErrors(error);
    expect(split.codes).toEqual(['MATCHED_LOT_REQUIRED', 'REINSPECTION_REASON_REQUIRED']);
    expect(split.rest).toMatchObject({ kind: 'validation', errors: [{ code: 'OTHER' }] });
    expect(splitRuleErrors({ kind: 'http', status: 400, code: 'MATCHED_LOT_REQUIRED' })).toEqual({
      codes: ['MATCHED_LOT_REQUIRED'],
      rest: null,
    });
    expect(splitRuleErrors({ kind: 'network' })).toEqual({ codes: [], rest: { kind: 'network' } });
  });

  it('두 코드 모두 한국어 · 베트남어 문구가 있다', () => {
    for (const code of ['MATCHED_LOT_REQUIRED', 'REINSPECTION_REASON_REQUIRED'] as const) {
      expect(messages.iqcInboundLot.drawer.ruleErrors[code]).not.toBe('');
      expect(viMessages.iqcInboundLot.drawer.ruleErrors[code]).not.toBe('');
    }
  });
});

describe('W-01-01 작업 이력 「상세 내용」 — 작업 유형마다 꼭 필요한 한 가지(사용자 결정 2026-11-30)', () => {
  const h = messages.iqcInboundLot.history;
  /* 요약 칸은 계약이 모양을 적지 않은 JSON 이라(생성 타입은 빈 객체) 서버 모양 그대로 싣고 줄 하나로 맞춘다. */
  const event = (over: Record<string, unknown>): InspectionRequestEventForward =>
    ({
      occurredAt: '2099-11-11T01:00:00Z',
      eventCode: 'CONFIRMED',
      actorName: null,
      detail: null,
      inspectionResultId: null,
      summaryBefore: null,
      summaryAfter: null,
      reason: null,
      ...over,
    }) as InspectionRequestEventForward;
  const context = (refs: Record<number, { no: string; lots: [number, string][] }> = {}) => ({
    inboundLotOf: (id: number) => {
      const ref = refs[id];
      return ref === undefined ? undefined : { inboundLotNo: ref.no, lotNoOf: new Map(ref.lots) };
    },
  });
  const summary = (over: Record<string, unknown>) => ({
    inspectionRound: 2,
    overallJudgmentCode: 'REJECTED',
    inspectedQty: 200,
    matchedLotNos: ['SYN|0001', 'SYN|0002'],
    reinspectionReasonCode: null,
    ...over,
  });

  it('결과 기록 · 삭제는 회차와 판정만 — 수량 · 매칭 LOT 은 싣지 않는다', () => {
    const added = event({
      eventCode: 'RESULT_ADDED',
      detail: '서버 한 줄',
      summaryAfter: summary({}),
    });
    const deleted = event({
      eventCode: 'RESULT_DELETED',
      summaryBefore: summary({ inspectionRound: 3, overallJudgmentCode: 'HELD' }),
    });

    expect(eventEssentialOf(added, context())).toEqual({
      kind: 'result',
      round: 2,
      before: null,
      after: 'REJECTED',
      changed: [],
    });
    expect(eventEssentialOf(deleted, context())).toEqual({
      kind: 'result',
      round: 3,
      before: null,
      after: 'HELD',
      changed: [],
    });
  });

  it('결과 수정 — 판정이 바뀌면 전 → 후, 그대로면 바뀐 항목 이름만', () => {
    const judged = event({
      eventCode: 'RESULT_UPDATED',
      summaryBefore: summary({}),
      summaryAfter: summary({ overallJudgmentCode: 'ACCEPTED', matchedLotNos: ['SYN|0001'] }),
    });
    const edited = event({
      eventCode: 'RESULT_UPDATED',
      summaryBefore: summary({ rejectedQty: 200 }),
      summaryAfter: summary({ rejectedQty: 50, acceptedQty: 150, matchedLotNos: ['SYN|0001'] }),
    });

    expect(eventEssentialOf(judged, context())).toEqual({
      kind: 'result',
      round: 2,
      before: 'REJECTED',
      after: 'ACCEPTED',
      changed: [],
    });
    expect(eventEssentialOf(edited, context())).toEqual({
      kind: 'result',
      round: 2,
      before: null,
      after: 'REJECTED',
      changed: [h.changedNames.inspectedQty, h.changedNames.matchedLots],
    });
  });

  it('판정 확정은 종합 판정, 확정 취소는 사유 — LOT 수 · 부적합 번호는 싣지 않는다', () => {
    const confirmed = event({
      detail: '불합격 — 자재 관리 LOT 1개 불량 · 부적합 TST-NC-1',
      summaryAfter: { overallJudgmentCode: 'REJECTED', lotCount: 1, nonconformanceNo: 'TST-NC-1' },
    });
    const cancelled = event({
      eventCode: 'CONFIRM_CANCELLED',
      detail: '이전 확정: 불합격 · 부적합 1건 취소 (사유: 합성 취소 사유)',
      reason: '합성 취소 사유',
    });

    expect(eventEssentialOf(confirmed, context())).toEqual({ kind: 'judgment', code: 'REJECTED' });
    expect(eventEssentialOf(cancelled, context())).toEqual({
      kind: 'reason',
      text: '합성 취소 사유',
    });
    /* 사유 없이 취소했으면 빈 칸 대신 「—」. */
    expect(eventEssentialOf(event({ eventCode: 'CONFIRM_CANCELLED' }), context())).toEqual({
      kind: 'text',
      text: '—',
    });
  });

  it('검사 의뢰 생성은 생긴 까닭만 — 서버 한 줄의 앞머리', () => {
    expect(
      eventEssentialOf(
        event({ eventCode: 'REQUESTED', detail: '입하 마감 — 자재 관리 LOT 1개 · 50000 EA' }),
        context(),
      ),
    ).toEqual({ kind: 'text', text: '입하 마감' });
  });

  it('요약이 없는 옛 이력은 서버 한 줄을 다듬어 그대로, 그것도 없으면 사유, 없으면 「—」', () => {
    expect(
      eventEssentialOf(
        event({ eventCode: 'RESULT_UPDATED', detail: '결과 2 수정 — 합격 → 불합격' }),
        context(),
      ),
    ).toEqual({ kind: 'text', text: '2회차 수정 · 합격 → 불합격' });
    expect(
      eventEssentialOf(event({ eventCode: 'SKIPPED', reason: '합성 생략 사유' }), context()),
    ).toEqual({
      kind: 'text',
      text: '합성 생략 사유',
    });
    expect(eventEssentialOf(event({ eventCode: 'SKIPPED' }), context())).toEqual({
      kind: 'text',
      text: '—',
    });
  });

  it('T139 분리는 떠난 쪽 「옮긴 LOT → 새 입하 LOT」, 생긴 쪽 「원래 입하 LOT 에서 n개」', () => {
    const refs = {
      7002: { no: 'IL-20991231-0004', lots: [[9003, 'SYN|0003']] as [number, string][] },
      7001: { no: 'IL-20991231-0003', lots: [] },
    };
    const out = event({
      eventCode: 'SPLIT_OUT',
      summaryAfter: { newInspectionRequestId: 502, newInboundLotId: 7002, movedLotIds: [9003] },
    });
    const into = event({
      eventCode: 'SPLIT_IN',
      summaryAfter: { fromInspectionRequestId: 501, fromInboundLotId: 7001, movedLotIds: [9003] },
    });
    const textOf = (row: InspectionRequestEventForward, ctx = context(refs)) => {
      const essential = eventEssentialOf(row, ctx);
      return essential.kind === 'text' ? essential.text : null;
    };

    expect(textOf(out)).toBe(h.splitOut(['0003'], 1, 'IL-20991231-0004'));
    expect(textOf(into)).toBe(h.splitIn('IL-20991231-0003', 1));
    /* 상대 입하 LOT 을 못 읽으면 개수로 보인다. */
    expect(textOf(out, context())).toBe(h.splitOut(null, 1, null));
  });
});
