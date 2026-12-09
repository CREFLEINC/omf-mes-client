import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

import { selectableLookupOptions } from '../../patterns/lookup-display';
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

/** 두 탭 — 「검사 결과」(목록 · 상세) | 「불량 분석」(추이 · 분포). 탭마다 주소가 따로다(사용자 지시 2026-12-09). */
export type InsightTab = 'results' | 'analysis';

export const DEFECT_ANALYSIS_PATH = '/quality/defect-analysis';

export interface InspectionResultLookupSources {
  inspectionType: InspectionLookup;
  item: InspectionLookup;
  process: InspectionLookup;
  judgment: InspectionLookup;
}

/** 처음 열 때 · 초기화할 때의 조건 — 시작일 · 종료일은 오늘(공장 날짜)이다(사용자 지시 · omf-all-around#217). */
export const todayFilters = (): InspectionInsightFilters => {
  const today = plantToday();
  return { ...EMPTY_INSPECTION_INSIGHT_FILTERS, from: today, to: today };
};

/** 불량 분석 탭이 처음 보이는 날 수 — 오늘까지 7일(사용자 결정 2026-12-09). 하루치로는 추이가 막대 하나뿐이다. */
export const ANALYSIS_DEFAULT_DAYS = 7;

const daysBefore = (day: string, days: number): string => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - days);
  return at.toISOString().slice(0, 10);
};

/** 탭마다의 처음 조건 — 검사 결과는 오늘, 불량 분석은 최근 7일. */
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

/** 불량 분석이 쓰지 않는 조건(판정 · LOT)을 비운다 — 추이는 판정으로 거르지 않고, 분석은 기간이 있어야 한다. */
const forAnalysis = (filters: InspectionInsightFilters): InspectionInsightFilters => ({
  ...filters,
  overallJudgmentCode: '',
  lotNo: '',
});

/*
 * 한 탭에서 조회한 조건을 다른 탭이 이어받는다 — 탭을 나누기 전에는 한 조회 줄을 두 보기가 함께 썼다. 탭을 옮길 때마다 기간이
 * 오늘로 돌아가면 같은 기간을 다시 넣어야 한다. 화면을 새로 고치면 잊는다(주소에 든 조건이 먼저다).
 *
 * 기간은 사용자가 고친 것만 이어받는다 — 처음 기간이 탭마다 달라(오늘 · 최근 7일), 손대지 않은 기간까지 넘기면
 * 검사 결과 탭을 거쳐 온 불량 분석이 늘 오늘 하루로 열린다.
 */
let carried: InspectionInsightFilters | null = null;
/** 이어받을 기간이 적은 탭의 처음 기간 그대로인가. */
let carriedPeriodUntouched = false;

/** 시험용 — 이어받을 조건을 비운다. */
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
  /* LOT 만으로 조회하던 조건에는 기간이 없다 — 분석은 처음 기간으로 채운다. */
  const analysis = forAnalysis(carried);
  return carriedPeriodUntouched || analysis.from === '' || analysis.to === ''
    ? { ...analysis, from, to }
    : analysis;
};

export const useInsightConditions = (lookups: InspectionResultLookupSources, tab: InsightTab) => {
  const [searchParams, setSearchParams] = useSearchParams();
  /*
   * 조건 없이 들어오면 다른 탭에서 조회하던 조건을, 없으면 오늘을 채운다(사용자 지시 · #217). 주소에 기간 · LOT 이 이미 있으면
   * (다른 화면에서 건 연결 · 새로 고침) 그대로 둔다. 기록을 늘리지 않게 주소를 바꿔 끼운다.
   */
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
            /* 분석 탭에 없는 칸(판정 · LOT)은 검사 결과 탭에서 고른 값을 지킨다. */
            overallJudgmentCode: carried?.overallJudgmentCode ?? '',
            lotNo: carried?.lotNo ?? '',
          };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 조건 값이 바뀔 때만 적는다.
  }, [conditionKey, queriesEnabled, tab]);
  const options: InspectionFilterOptions = {
    /* 검사 유형 이름은 화면 안 다른 자리와 같은 말 — 「IQC (수입검사)」(사용자 2026-10-30). 모르는 코드는 기준정보 이름 그대로. */
    inspectionType: selectableLookupOptions(lookups.inspectionType, filters.inspectionTypeCode).map(
      (option) =>
        lookups.inspectionType.entries.some((entry) => entry.value === option.value)
          ? { ...option, label: TYPE_LABELS.get(option.value) ?? option.label }
          : option,
    ),
    process: selectableLookupOptions(lookups.process, filters.processId),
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
