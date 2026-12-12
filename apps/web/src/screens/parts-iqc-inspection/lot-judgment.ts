import type {
  ApiError,
  InspectionLotForward,
  InspectionLotJudgmentForward,
  InspectionResultSummaryForward,
} from '@omf-mes/api-client';

export const judgmentRank = (code: string | null | undefined): number =>
  code === 'REJECTED' ? 2 : code === 'HELD' ? 1 : code === 'ACCEPTED' ? 0 : -1;

export const isOverride = (before: string | null | undefined, after: string | null): boolean =>
  judgmentRank(before) >= 1 &&
  judgmentRank(after) >= 0 &&
  judgmentRank(after) < judgmentRank(before);

export interface OverriddenLot {
  lotId: number;
  previousSeqNo: number;
  previousJudgmentCode: string;
}

export const overriddenLotsOf = ({
  results,
  editingResultId,
  seqNo,
  matchedLotIds,
  judgmentCode,
}: {
  results: readonly InspectionResultSummaryForward[];
  editingResultId: number | null;
  seqNo: number;
  matchedLotIds: readonly number[];
  judgmentCode: string | null;
}): OverriddenLot[] => {
  if (judgmentRank(judgmentCode) < 0) return [];

  return matchedLotIds.flatMap((lotId): OverriddenLot[] => {
    const previous = results
      .filter(
        (result) =>
          result.inspectionResultId !== editingResultId &&
          result.seqNo < seqNo &&
          result.matchedLotIds.includes(lotId),
      )
      .reduce<InspectionResultSummaryForward | null>(
        (latest, result) => (latest === null || result.seqNo > latest.seqNo ? result : latest),
        null,
      );

    return previous !== null && isOverride(previous.overallJudgmentCode, judgmentCode)
      ? [
          {
            lotId,
            previousSeqNo: previous.seqNo,
            previousJudgmentCode: previous.overallJudgmentCode ?? '',
          },
        ]
      : [];
  });
};

export const lotJudgmentsOf = (inspection: {
  lots?: readonly InspectionLotForward[];
  results?: readonly InspectionResultSummaryForward[];
  lotJudgments?: readonly InspectionLotJudgmentForward[];
}): InspectionLotJudgmentForward[] => {
  const lots = inspection.lots ?? [];
  const results = inspection.results ?? [];
  const order = (lotId: number): number => {
    const index = lots.findIndex((lot) => lot.lotId === lotId);
    return index < 0 ? Number.MAX_SAFE_INTEGER : index;
  };

  if (inspection.lotJudgments !== undefined) {
    return inspection.lotJudgments
      .filter((each) => each.resultId !== null)
      .sort((a, b) => order(a.lotId) - order(b.lotId));
  }

  return lots.flatMap((lot): InspectionLotJudgmentForward[] => {
    const matched = results
      .filter((result) => result.matchedLotIds.includes(lot.lotId))
      .sort((a, b) => a.seqNo - b.seqNo);
    const last = matched.at(-1);
    if (last === undefined) return [];

    return [
      {
        lotId: lot.lotId,
        lotNo: lot.lotNo,
        judgmentCode: last.overallJudgmentCode,
        resultId: last.inspectionResultId,
        resultSeqNo: last.seqNo,
        superseded: matched.slice(0, -1).map((result) => ({
          resultId: result.inspectionResultId,
          resultSeqNo: result.seqNo,
          judgmentCode: result.overallJudgmentCode,
        })),
        reinspectionReasonCode: last.reinspectionReasonCode ?? null,
        reinspectionReasonName: last.reinspectionReasonName ?? null,
      },
    ];
  });
};

export type JudgmentRuleCode = 'MATCHED_LOT_REQUIRED' | 'REINSPECTION_REASON_REQUIRED';

const RULE_CODES: readonly string[] = ['MATCHED_LOT_REQUIRED', 'REINSPECTION_REASON_REQUIRED'];

const isRuleCode = (code: string | undefined): code is JudgmentRuleCode =>
  code !== undefined && RULE_CODES.includes(code);

export const splitRuleErrors = (
  error: ApiError | null,
): { codes: JudgmentRuleCode[]; rest: ApiError | null } => {
  if (error === null) return { codes: [], rest: null };
  if (error.kind === 'http') {
    return isRuleCode(error.code)
      ? { codes: [error.code], rest: null }
      : { codes: [], rest: error };
  }
  if (error.kind !== 'validation') return { codes: [], rest: error };

  const codes = [...new Set(error.errors.map((item) => item.code).filter(isRuleCode))];
  const others = error.errors.filter((item) => !isRuleCode(item.code));

  return {
    codes,
    rest: others.length === 0 ? null : { ...error, errors: others },
  };
};
