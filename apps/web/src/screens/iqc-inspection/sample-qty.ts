export interface SamplingRule {
  samplingMethodCode: string;
  samplingRatio: number | null;
  samplingQty?: number | null;
}

const FULL_INSPECTION = 'FULL_INSPECTION';

export const sampleQtyOf = (targetQty: number, rule: SamplingRule | null): number => {
  if (rule === null || rule.samplingMethodCode === FULL_INSPECTION) return targetQty;
  if (rule.samplingQty != null) return Math.min(targetQty, rule.samplingQty);
  if (rule.samplingRatio === null) return targetQty;
  const sampled = Math.ceil(Number(((targetQty * rule.samplingRatio) / 100).toFixed(6)));

  return Math.min(targetQty, Math.max(1, sampled));
};
