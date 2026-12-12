import { cycleLabelOf } from './cycle-label';
import type { InspectionResult } from './queries';

export interface InspectionResultTreeRow {
  result: InspectionResult;
  depth: number;
  cycleLabel: string | null;
}

export const toInspectionResultTreeRows = (
  results: readonly InspectionResult[],
): InspectionResultTreeRow[] => {
  const nodes = new Map<
    number,
    { depth: number; inspectionRequestId: number; inspectionRound: number; valid: boolean }
  >();

  return results.map((result) => {
    const parent =
      result.previousResultId === undefined ? undefined : nodes.get(result.previousResultId);
    const validParent =
      parent !== undefined &&
      parent.valid &&
      parent.inspectionRequestId === result.inspectionRequestId &&
      parent.inspectionRound < result.inspectionRound;
    const valid = result.previousResultId === undefined || validParent;
    const depth = validParent ? parent.depth + 1 : 0;
    nodes.set(result.inspectionResultId, {
      depth,
      inspectionRequestId: result.inspectionRequestId,
      inspectionRound: result.inspectionRound,
      valid,
    });
    const cycleLabel = cycleLabelOf(result);
    return { result, depth: cycleLabel === null ? depth : 0, cycleLabel };
  });
};
