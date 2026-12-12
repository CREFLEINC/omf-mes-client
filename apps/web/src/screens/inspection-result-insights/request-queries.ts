import type { paths } from '@omf-mes/api-client';

import {
  isCalendarDate,
  periodProblem,
  type InspectionInsightFilters,
  type InspectionResultSort,
} from './filters';

type InspectionResultListQuery = NonNullable<
  paths['/quality/inspection-results']['get']['parameters']['query']
>;

export type InspectionListQuery = InspectionResultListQuery;
export type InspectionSummaryQuery = NonNullable<
  NonNullable<paths['/quality/inspection-results/summary']['get']>['parameters']['query']
>;
export type DefectRateTrendQuery = NonNullable<
  NonNullable<paths['/quality/inspection-results/defect-rate-trend']['get']>['parameters']['query']
>;
export type DefectDistributionQuery = NonNullable<
  NonNullable<paths['/quality/defect-records/distribution']['get']>['parameters']['query']
>;
export type DistributionGroup = NonNullable<DefectDistributionQuery['groupBy']>;
export type DefectRecordListQuery = NonNullable<
  paths['/quality/defect-records']['get']['parameters']['query']
>;

const pad = (value: number): string => String(value).padStart(2, '0');

const zone = (): string => {
  const offsetMinutes = -new Date().getTimezoneOffset();
  const absolute = Math.abs(offsetMinutes);

  return `${offsetMinutes < 0 ? '-' : '+'}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
};

const startOfDay = (date: string): string => `${date}T00:00:00${zone()}`;
const endOfDay = (date: string): string => `${date}T23:59:59${zone()}`;

const toIdentifier = (raw: string): number | undefined => {
  if (!/^\d+$/.test(raw)) return undefined;
  const value = Number(raw);
  return Number.isSafeInteger(value) && value >= 1 ? value : undefined;
};

const hasValidPeriod = (filters: InspectionInsightFilters): boolean =>
  isCalendarDate(filters.from) && isCalendarDate(filters.to) && filters.from <= filters.to;

const toCommonQuery = (filters: InspectionInsightFilters): InspectionSummaryQuery | null => {
  if (!hasValidPeriod(filters)) return null;
  const query: InspectionSummaryQuery = {
    inspectedFrom: startOfDay(filters.from),
    inspectedTo: endOfDay(filters.to),
    finalRoundOnly: filters.finalRoundOnly,
  };
  if (filters.inspectionTypeCode !== '') query.inspectionTypeCode = filters.inspectionTypeCode;
  const itemId = toIdentifier(filters.itemId);
  const processId = toIdentifier(filters.processId);
  if (itemId !== undefined) query.itemId = itemId;
  if (processId !== undefined) query.processId = processId;
  if (filters.overallJudgmentCode !== '') query.overallJudgmentCode = filters.overallJudgmentCode;
  if (filters.calibrationExpired !== '') query.calibrationExpired = filters.calibrationExpired;
  return query;
};

export const toInspectionSummaryQuery = (
  filters: InspectionInsightFilters,
): InspectionSummaryQuery | null => toCommonQuery(filters);

export const toDefectRateTrendQuery = (
  filters: InspectionInsightFilters,
): DefectRateTrendQuery | null => {
  const query = toCommonQuery(filters);
  if (query === null) return null;
  delete query.overallJudgmentCode;
  return query;
};

export const toInspectionListQuery = (
  filters: InspectionInsightFilters,
  sort: InspectionResultSort,
  page: number,
  lotId?: number,
  size?: number,
): InspectionListQuery | null => {
  const hasLot = filters.lotNo.trim() !== '';
  if (hasLot && lotId === undefined) return null;
  if (!hasLot && periodProblem(filters) !== null) return null;
  const common: InspectionListQuery | null = hasLot
    ? withoutPeriod(filters)
    : toCommonQuery(filters);
  if (common === null) return null;
  const query: InspectionListQuery = { ...common, sort };
  if (hasLot) query.lotId = lotId;
  if (Number.isSafeInteger(page) && page > 1) query.page = page;
  if (size !== undefined) query.size = size;
  return query;
};

const withoutPeriod = (filters: InspectionInsightFilters): InspectionListQuery => {
  const query: InspectionListQuery = { finalRoundOnly: filters.finalRoundOnly };
  if (filters.inspectionTypeCode !== '') query.inspectionTypeCode = filters.inspectionTypeCode;
  const itemId = toIdentifier(filters.itemId);
  const processId = toIdentifier(filters.processId);
  if (itemId !== undefined) query.itemId = itemId;
  if (processId !== undefined) query.processId = processId;
  if (filters.overallJudgmentCode !== '') query.overallJudgmentCode = filters.overallJudgmentCode;
  if (filters.calibrationExpired !== '') query.calibrationExpired = filters.calibrationExpired;
  return query;
};

export const DEFECT_RECORD_FETCH_SIZE = 100;

export interface DefectRecordScope {
  defectCodeId: number;
  occurrenceProcessId?: number;
  detectionProcessId?: number;
}

export const toDefectRecordListQuery = (
  filters: InspectionInsightFilters,
  scope: DefectRecordScope,
): DefectRecordListQuery | null => {
  if (!hasValidPeriod(filters)) return null;
  const query: DefectRecordListQuery = {
    defectCodeId: scope.defectCodeId,
    detectedFrom: startOfDay(filters.from),
    detectedTo: endOfDay(filters.to),
    size: DEFECT_RECORD_FETCH_SIZE,
  };
  if (scope.occurrenceProcessId !== undefined)
    query.occurrenceProcessId = scope.occurrenceProcessId;
  if (scope.detectionProcessId !== undefined) query.detectionProcessId = scope.detectionProcessId;
  const itemId = toIdentifier(filters.itemId);
  if (itemId !== undefined) query.itemId = itemId;
  if (filters.inspectionTypeCode !== '') query.sourceCode = filters.inspectionTypeCode;
  return query;
};

export const toDefectDistributionQuery = (
  filters: InspectionInsightFilters,
  groupBy: DistributionGroup,
  sourceAxisCode: string,
): DefectDistributionQuery | null => {
  if (!hasValidPeriod(filters)) return null;
  const query: DefectDistributionQuery = {
    detectedFrom: startOfDay(filters.from),
    detectedTo: endOfDay(filters.to),
    groupBy,
  };
  const itemId = toIdentifier(filters.itemId);
  if (itemId !== undefined) query.itemId = itemId;
  if (sourceAxisCode !== '') query.sourceCode = sourceAxisCode;
  return query;
};
