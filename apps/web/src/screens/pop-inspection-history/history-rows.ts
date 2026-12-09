import type { components } from '@omf-mes/api-client';

export type InspectionRequest = components['schemas']['InspectionRequest'];
export type InspectionResult = components['schemas']['InspectionResult'];

/** 판정 — 합격 · 불합격 · 보류, 아직 판정이 없으면 `null`(미검사). */
export type JudgmentCode = 'ACCEPTED' | 'REJECTED' | 'HELD';

const JUDGMENTS: readonly string[] = ['ACCEPTED', 'REJECTED', 'HELD'];

const judgmentOf = (code: string | null | undefined): JudgmentCode | null =>
  code !== null && code !== undefined && JUDGMENTS.includes(code) ? (code as JudgmentCode) : null;

/**
 * 의뢰 한 건의 판정 — 확정한 종합 판정이 있으면 그것, 없으면 LOT 판정 수로 본다
 * (불합격이 하나라도 있으면 불합격, 그다음 보류, 모두 합격이면 합격). 판정이 하나도 없으면 `null`.
 */
export const requestJudgmentOf = (request: InspectionRequest): JudgmentCode | null => {
  const confirmed = judgmentOf(request.overallJudgmentCode);

  if (confirmed !== null) return confirmed;

  const summary = request.lotJudgmentSummary;

  if (summary === undefined) return null;
  if (summary.rejected > 0) return 'REJECTED';
  if (summary.held > 0) return 'HELD';

  return summary.accepted > 0 && summary.notInspected === 0 ? 'ACCEPTED' : null;
};

export interface InspectionLotRow {
  key: string;
  no: number;
  lotNo: string | null;
  qty: number | null;
  judgment: JudgmentCode | null;
  inspectedAt: string | null;
  inspectorName: string | null;
  defects: readonly string[];
}

/** 출하 지시서의 검사 의뢰인가 — 피킹 LOT 마다 판정한다. 아니면 LOT 하나를 회차로 판정한 옛 의뢰다. */
export const isShipmentRequest = (request: InspectionRequest): boolean =>
  request.targetTypeCode === 'SHIPMENT_REQUEST' && (request.lotId ?? null) === null;

/**
 * 「LOT 판정」 표의 줄.
 *
 * - 출하 지시서 의뢰: 피킹 LOT 마다 한 줄(교체로 빠진 LOT 은 뺀다) — 그 LOT 에 지금 적용된 판정과 그 판정을 낸 검사.
 * - 옛 의뢰: 검사 회차마다 한 줄(회차 차례).
 */
export const lotRowsOf = (
  request: InspectionRequest | undefined,
  rounds: readonly InspectionResult[],
): InspectionLotRow[] => {
  if (request === undefined) return [];

  if (!isShipmentRequest(request)) {
    return [...rounds]
      .sort((a, b) => a.inspectionRound - b.inspectionRound)
      .map((round, index) => ({
        key: `r-${String(round.inspectionResultId)}`,
        no: index + 1,
        lotNo: round.lotNo ?? null,
        qty: round.inspectedQty,
        judgment: judgmentOf(round.overallJudgmentCode),
        inspectedAt: round.inspectedAt,
        inspectorName: round.inspectorName ?? null,
        defects: round.defects.map((defect) => defect.defectName),
      }));
  }

  const judgments = new Map(
    (request.lotJudgments ?? []).map((judgment) => [judgment.lotId, judgment]),
  );
  const results = new Map(
    (request.results ?? []).map((result) => [result.inspectionResultId, result]),
  );

  return (request.lots ?? [])
    .filter((lot) => lot.pickStatusCode !== 'REPLACED')
    .map((lot, index) => {
      const judgment = judgments.get(lot.lotId);
      const result =
        judgment?.resultId === null || judgment?.resultId === undefined
          ? undefined
          : results.get(judgment.resultId);

      return {
        key: `l-${String(lot.lotId)}`,
        no: index + 1,
        lotNo: lot.lotNo,
        qty: lot.lotQty,
        judgment: judgmentOf(judgment?.judgmentCode),
        inspectedAt: result?.inspectedAt ?? null,
        inspectorName: result?.inspectorName ?? null,
        defects: result?.defectNames ?? [],
      };
    });
};

/** 가장 늦은 검사 — 요약의 「검사 일시」와 검사자. 검사한 줄이 없으면 `null`. */
export const lastInspectionOf = (
  rows: readonly InspectionLotRow[],
): { inspectedAt: string; inspectorName: string | null } | null =>
  rows.reduce<{ inspectedAt: string; inspectorName: string | null } | null>((last, row) => {
    if (row.inspectedAt === null) return last;
    if (last !== null && Date.parse(last.inspectedAt) >= Date.parse(row.inspectedAt)) return last;

    return { inspectedAt: row.inspectedAt, inspectorName: row.inspectorName };
  }, null);
