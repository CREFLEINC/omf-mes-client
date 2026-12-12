import { messages } from '@omf-mes/i18n';

import { canConfirm, type QuantityTotals } from './quantity-draft';

const t = messages.pqcInspection.result;

export interface ConfirmGateInput {
  isConfirmed: boolean;
  canInputInspection: boolean;
  totals: QuantityTotals;
  judgment: string;
  isAllJudged: boolean;
}

export const toConfirmBlockedReason = (input: ConfirmGateInput): string | null => {
  if (input.isConfirmed) return t.confirmed;
  if (!input.canInputInspection) return t.confirmBlockedByTerminal;
  if (!canConfirm(input.totals)) return t.confirmBlockedByTotals;
  if (input.judgment === '') return t.confirmBlockedByJudgment;
  if (!input.isAllJudged) return t.confirmBlockedByItems;

  return null;
};
