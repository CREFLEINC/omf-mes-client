import type { components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';

type Calibration = components['schemas']['Calibration'];

export const byRecentFirst = (items: readonly Calibration[]): Calibration[] =>
  [...items].sort((left, right) => (left.performedOn < right.performedOn ? 1 : -1));

export const historyLimitNote = (
  shown: number,
  totalCount: number | null,
  pageSize: number,
): string | null => {
  if (totalCount !== null) {
    return totalCount > shown ? messages.gaugeMaster.history.truncated(shown, totalCount) : null;
  }

  return shown >= pageSize ? messages.gaugeMaster.history.mayHaveMore(shown) : null;
};
