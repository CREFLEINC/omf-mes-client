import { toJudgmentDirection, type JudgmentDirection } from './judgment-direction';
import { formatMicro, readMicro, toTotals, type QuantityDraft } from './quantity-draft';

export interface TransitionPreview {
  accepted: string;
  rejected: string;
  held: string;
  direction: JudgmentDirection;
}

const fieldText = (raw: string): string => formatMicro(readMicro(raw));

export const toTransitionPreview = (
  draft: QuantityDraft,
  overallJudgmentCode: string,
  inspectedQty: number,
): TransitionPreview | null => {
  if (toTotals(draft, inspectedQty).kind === 'uncountable') return null;

  return {
    accepted: fieldText(draft.accepted),
    rejected: fieldText(draft.rejected),
    held: fieldText(draft.held),
    direction: toJudgmentDirection(overallJudgmentCode),
  };
};
