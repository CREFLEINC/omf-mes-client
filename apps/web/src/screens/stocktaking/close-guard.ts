import { messages } from '@omf-mes/i18n';

import type { CountSummaryView } from './types';

const t = messages.stocktaking;

export interface CloseGateInput {
  summary: CountSummaryView;
  hasClosedInSession: boolean;
}

const readCount = (value: number): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

export const closeBlockReason = (input: CloseGateInput): string | null => {
  if (input.hasClosedInSession) return t.actionReasons.closeAlreadyClosed;

  const uncounted = readCount(input.summary.uncountedCount);
  const variance = readCount(input.summary.varianceCount);

  if (uncounted === null || variance === null) return t.actionReasons.closeSummaryUnavailable;

  if (uncounted > 0) return t.actionReasons.closeUncounted(uncounted);
  if (variance > 0) return t.actionReasons.closeVariance(variance);

  return null;
};
