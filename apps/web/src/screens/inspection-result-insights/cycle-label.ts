import { messages } from '@omf-mes/i18n';

import type { InspectionResult } from './queries';

const t = messages.inspectionResultInsights.overview;

export const cycleLabelOf = (result: Pick<InspectionResult, 'confirmCycle'>): string | null => {
  const cycle = result.confirmCycle;
  if (cycle === undefined || cycle === null || !Number.isInteger(cycle) || cycle < 1) return null;
  return cycle === 1 ? t.firstCycle : t.reinspectionCycle(cycle - 1);
};
