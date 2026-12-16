import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

import { selectableLookupOptions } from '../../patterns/lookup-display';
import { useCurrentPlantFilter } from '../../patterns/master-data-plant';
import { plantToday } from '../../patterns/plant-time';
import type { InspectionFilterOptions } from './filter-bar';
import {
  EMPTY_INSPECTION_INSIGHT_FILTERS,
  readInspectionInsightFilters,
  type InspectionInsightFilters,
} from './filters';
import type { InspectionLookup } from './lookups';

const TYPE_LABELS = new Map<string, string>(
  Object.entries(messages.inspectionResultInsights.inspectionTypes),
);

export type InsightTab = 'results' | 'analysis';

export const DEFECT_ANALYSIS_PATH = '/quality/defect-analysis';

export interface InspectionResultLookupSources {
  inspectionType: InspectionLookup;
  item: InspectionLookup;
  process: InspectionLookup;
  judgment: InspectionLookup;
}

export const todayFilters = (): InspectionInsightFilters => {
  const today = plantToday();
  return { ...EMPTY_INSPECTION_INSIGHT_FILTERS, from: today, to: today };
};

export const ANALYSIS_DEFAULT_DAYS = 7;

const daysBefore = (day: string, days: number): string => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - days);
  return at.toISOString().slice(0, 10);
};

export const defaultFilters = (tab: InsightTab): InspectionInsightFilters => {
  const today = todayFilters();
  return tab === 'results'
    ? today
    : { ...today, from: daysBefore(today.to, ANALYSIS_DEFAULT_DAYS - 1) };
};

const FILTER_KEYS = [
  ['from', 'from'],
  ['to', 'to'],
  ['inspectionTypeCode', 'type'],
  ['itemId', 'item'],
  ['processId', 'process'],
  ['overallJudgmentCode', 'judgment'],
  ['lotNo', 'lot'],
  ['calibrationExpired', 'calibration'],
] as const;

export const withFilters = (
  current: URLSearchParams,
  filters: InspectionInsightFilters,
): URLSearchParams => {
  const next = new URLSearchParams(current);
  for (const [field, key] of FILTER_KEYS) {
    const value = filters[field].trim();
    if (value === '') next.delete(key);
    else next.set(key, value);
  }
  if (filters.finalRoundOnly) next.delete('rounds');
  else next.set('rounds', 'all');
  next.delete('page');
  next.delete('selected');
  return next;
};

const forAnalysis = (filters: InspectionInsightFilters): InspectionInsightFilters => ({
  ...filters,
  overallJudgmentCode: '',
  lotNo: '',
});

let carried: InspectionInsightFilters | null = null;
let carriedPeriodUntouched = false;

export const forgetCarriedConditions = (): void => {
  carried = null;
  carriedPeriodUntouched = false;
};

const carriedFor = (tab: InsightTab): InspectionInsightFilters => {
  const { from, to } = defaultFilters(tab);
  if (carried === null) return { ...EMPTY_INSPECTION_INSIGHT_FILTERS, from, to };
  if (tab === 'results') {
    if (carriedPeriodUntouched || (carried.from === '' && carried.lotNo === ''))
      return { ...carried, from, to };
    return carried;
  }
  const analysis = forAnalysis(carried);
  return carriedPeriodUntouched || analysis.from === '' || analysis.to === ''
    ? { ...analysis, from, to }
    : analysis;
};

export const useInsightConditions = (lookups: InspectionResultLookupSources, tab: InsightTab) => {
  const inCurrentPlant = useCurrentPlantFilter();
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const hasConditions =
      searchParams.has('from') ||
      searchParams.has('to') ||
      (tab === 'results' && searchParams.has('lot'));
    if (hasConditions) return;
    setSearchParams((current) => withFilters(current, carriedFor(tab)), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 열 때 한 번만 채운다.
  }, []);
  const filterState = readInspectionInsightFilters(searchParams, {
    inspectionTypeCodes: new Set(lookups.inspectionType.entries.map(({ value }) => value)),
    judgmentCodes: new Set(lookups.judgment.entries.map(({ value }) => value)),
    inspectionTypeReady:
      !lookups.inspectionType.isLoading &&
      !lookups.inspectionType.isError &&
      !lookups.inspectionType.truncated,
    judgmentReady:
      !lookups.judgment.isLoading && !lookups.judgment.isError && !lookups.judgment.truncated,
  });
  const filters = tab === 'analysis' ? forAnalysis(filterState.filters) : filterState.filters;
  const queriesEnabled = filterState.kind === 'VALID';
  const conditionKey = JSON.stringify(filters);
  useEffect(() => {
    if (!queriesEnabled) return;
    if (filters.from === '' && filters.to === '' && filters.lotNo === '') return;
    const initial = defaultFilters(tab);
    carriedPeriodUntouched = filters.from === initial.from && filters.to === initial.to;
    carried =
      tab === 'results'
        ? filters
        : {
            ...filters,
            overallJudgmentCode: carried?.overallJudgmentCode ?? '',
            lotNo: carried?.lotNo ?? '',
          };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 조건 값이 바뀔 때만 적는다.
  }, [conditionKey, queriesEnabled, tab]);
  const options: InspectionFilterOptions = {
    inspectionType: selectableLookupOptions(lookups.inspectionType, filters.inspectionTypeCode).map(
      (option) =>
        lookups.inspectionType.entries.some((entry) => entry.value === option.value)
          ? { ...option, label: TYPE_LABELS.get(option.value) ?? option.label }
          : option,
    ),
    process: selectableLookupOptions(lookups.process, filters.processId, (entry) =>
      inCurrentPlant(entry.plantId),
    ),
    judgment: selectableLookupOptions(lookups.judgment, filters.overallJudgmentCode),
  };
  const search = (next: InspectionInsightFilters): void =>
    setSearchParams((current) => withFilters(current, next));
  return {
    searchParams,
    setSearchParams,
    filterState,
    filters,
    queriesEnabled,
    options,
    search,
    reset: () => search(defaultFilters(tab)),
  };
};
