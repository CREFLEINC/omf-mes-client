import type { components } from '@omf-mes/api-client';

type ItemSpec = components['schemas']['InspectionItemSpec'];

export const ACCEPTED = 'ACCEPTED';
export const REJECTED = 'REJECTED';
export const HELD = 'HELD';

export type ItemJudgment = 'ACCEPTED' | 'REJECTED' | null;

export type ItemKind = 'dimension' | 'check' | 'xrf';

export const kindOf = (item: Pick<ItemSpec, 'dataTypeCode'>): ItemKind =>
  item.dataTypeCode === 'NUMERIC' ? 'dimension' : item.dataTypeCode === 'XRF' ? 'xrf' : 'check';

export const judgeValue = (
  value: number | null,
  item: Pick<ItemSpec, 'lowerLimit' | 'upperLimit'>,
): ItemJudgment => {
  if (value === null) return null;
  const { lowerLimit, upperLimit } = item;
  if (lowerLimit !== undefined && lowerLimit !== null && value < lowerLimit) return REJECTED;
  if (upperLimit !== undefined && upperLimit !== null && value > upperLimit) return REJECTED;
  return ACCEPTED;
};

export const acceptanceOf = (
  item: Pick<ItemSpec, 'acceptanceNumber'>,
  versionAcceptance: number | null,
): number => item.acceptanceNumber ?? versionAcceptance ?? 0;

export const judgeDimension = (
  values: readonly (number | null)[],
  item: ItemSpec,
  versionAcceptance: number | null,
): { judgment: ItemJudgment; outCount: number } => {
  const judged = values.map((value) => judgeValue(value, item));
  const outCount = judged.filter((j) => j === REJECTED).length;
  if (judged.some((j) => j === null)) return { judgment: null, outCount };
  return {
    judgment: outCount > acceptanceOf(item, versionAcceptance) ? REJECTED : ACCEPTED,
    outCount,
  };
};

export interface JudgmentInput {
  inspectedQty: number | null;
  dimensions: { judgment: ItemJudgment; outCount: number }[];
  checks: ItemJudgment[];
  requiredDimensions?: boolean[];
  requiredChecks?: boolean[];
  aqlAcceptance?: number | null;
  checkDefects?: (number | null)[];
}

const checkDefectOf = (input: JudgmentInput, judgment: ItemJudgment, index: number): number => {
  if (judgment !== REJECTED) return 0;
  return (input.aqlAcceptance ?? null) === null ? 1 : (input.checkDefects?.[index] ?? 0);
};

export const rejectedQtyOf = (input: JudgmentInput): number => {
  const dimension = input.dimensions
    .filter((d) => d.judgment === REJECTED)
    .reduce((sum, d) => sum + d.outCount, 0);
  const total =
    dimension + input.checks.reduce((sum, j, index) => sum + checkDefectOf(input, j, index), 0);
  return input.inspectedQty === null ? total : Math.min(total, input.inspectedQty);
};

/** 「(불량 항목 N)」 표시용 — NG 로 판정된 검사 항목 수. 저장에 쓰는 불량 수량(rejectedQtyOf)과 따로 센다(omf-all-around#504). */
export const defectItemCountOf = (input: JudgmentInput): number =>
  input.dimensions.filter((d) => d.judgment === REJECTED).length +
  input.checks.filter((j) => j === REJECTED).length;

export const suggestedJudgmentOf = (input: JudgmentInput): 'ACCEPTED' | 'REJECTED' | null => {
  if (input.inspectedQty === null || input.inspectedQty <= 0) return null;
  const parts: ItemJudgment[] = [...input.dimensions.map((d) => d.judgment), ...input.checks];
  const aql = input.aqlAcceptance ?? null;
  if (aql === null && parts.some((p) => p === REJECTED)) return REJECTED;
  if (aql !== null) {
    if (input.dimensions.some((d) => d.judgment === REJECTED)) return REJECTED;
    const visual = input.checks.reduce((sum, j, index) => sum + checkDefectOf(input, j, index), 0);
    if (visual > aql) return REJECTED;
    if (
      input.checks.some(
        (j, index) => j === REJECTED && (input.checkDefects?.[index] ?? null) === null,
      )
    )
      return null;
  }
  const required = [
    ...input.dimensions.map((_, i) => input.requiredDimensions?.[i] ?? true),
    ...input.checks.map((_, i) => input.requiredChecks?.[i] ?? true),
  ];
  const mustFill = required.some(Boolean) ? parts.filter((_, i) => required[i]) : parts;
  if (mustFill.some((p) => p === null)) return null;
  return ACCEPTED;
};

export const serverExpectedOf = (
  rejectedQty: number,
  versionAcceptance: number | null,
  heldQty = 0,
  dimensionRejected = false,
): 'ACCEPTED' | 'REJECTED' | 'HELD' | null => {
  if (versionAcceptance === null) return null;
  if (dimensionRejected || rejectedQty > versionAcceptance) return REJECTED;
  return heldQty > 0 ? HELD : ACCEPTED;
};
