import { DATA_TYPES } from './measurement-draft';
import { isOutOfSpec, type MeasurementRow } from './measurement-rows';

export const ITEM_JUDGMENTS = {
  accepted: 'ACCEPTED',
  rejected: 'REJECTED',
} as const;

export const standsAutomatically = (row: MeasurementRow): boolean =>
  row.automaticJudgment &&
  row.dataTypeCode === DATA_TYPES.numeric &&
  (row.spec.lower !== null || row.spec.upper !== null);

export const lacksLimits = (row: MeasurementRow): boolean =>
  row.automaticJudgment && row.dataTypeCode === DATA_TYPES.numeric && !standsAutomatically(row);

export const judgeAutomatically = (row: MeasurementRow): string | null => {
  if (!standsAutomatically(row)) return null;
  if (row.measured?.numericValue === null || row.measured?.numericValue === undefined) return null;

  return isOutOfSpec(row) ? ITEM_JUDGMENTS.rejected : ITEM_JUDGMENTS.accepted;
};
