import type { components, InspectionRequestListed } from '@omf-mes/api-client';

export type InspectionRequest = InspectionRequestListed;
export type InspectionResult = components['schemas']['InspectionResult'];

export type JudgmentCode = 'ACCEPTED' | 'REJECTED' | 'HELD';

const JUDGMENTS: readonly string[] = ['ACCEPTED', 'REJECTED', 'HELD'];

const judgmentOf = (code: string | null | undefined): JudgmentCode | null =>
  code !== null && code !== undefined && JUDGMENTS.includes(code) ? (code as JudgmentCode) : null;

export const requestJudgmentOf = (
  request: InspectionRequest,
  finalJudgments?: ReadonlyMap<number, string>,
): JudgmentCode | null => {
  const confirmed = judgmentOf(request.overallJudgmentCode);

  if (confirmed !== null) return confirmed;

  const summary = request.lotJudgmentSummary;

  if (summary === undefined) {
    return judgmentOf(finalJudgments?.get(request.inspectionRequestId) ?? request.lastJudgmentCode);
  }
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

export const isShipmentRequest = (request: InspectionRequest): boolean =>
  request.targetTypeCode === 'SHIPMENT_REQUEST' && (request.lotId ?? null) === null;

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

export const lastInspectionOf = (
  rows: readonly InspectionLotRow[],
): { inspectedAt: string; inspectorName: string | null } | null =>
  rows.reduce<{ inspectedAt: string; inspectorName: string | null } | null>((last, row) => {
    if (row.inspectedAt === null) return last;
    if (last !== null && Date.parse(last.inspectedAt) >= Date.parse(row.inspectedAt)) return last;

    return { inspectedAt: row.inspectedAt, inspectorName: row.inspectorName };
  }, null);
