import { EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useEffect } from 'react';
import { useSearchParams } from 'react-router';

import { selectableLookupOptions } from '../../patterns/lookup-display';
import { Segmented } from '../../patterns/segmented';
import { plantToday } from '../../patterns/plant-time';
import { PaneSplitter, useFitToViewport, usePaneSplit } from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import { InspectionInsightFilterBar } from './filter-bar';
import {
  EMPTY_INSPECTION_INSIGHT_FILTERS,
  readInspectionInsightFilters,
  readInspectionResultPage,
  readInspectionResultPageSize,
  readInspectionResultSort,
  type InspectionInsightFilters,
  type InspectionResultSort,
} from './filters';
import { DefectAnalysis } from './defect-analysis';
import { CalibrationNotice } from './summary-panels';
import type { InspectionLookup } from './lookups';
import { ResultDetail } from './result-detail';
import { ResultOverview } from './result-overview';

const t = messages.inspectionResultInsights;
const hubText = messages.common.inspectionHub;
const TYPE_LABELS = new Map<string, string>(
  Object.entries(messages.inspectionResultInsights.inspectionTypes),
);

/** 처음 열 때 · 초기화할 때의 조건 — 시작일 · 종료일은 오늘(공장 날짜)이다(사용자 지시 · omf-all-around#217). */
const todayFilters = (): InspectionInsightFilters => {
  const today = plantToday();
  return { ...EMPTY_INSPECTION_INSIGHT_FILTERS, from: today, to: today };
};

export interface InspectionResultLookupSources {
  inspectionType: InspectionLookup;
  item: InspectionLookup;
  process: InspectionLookup;
  judgment: InspectionLookup;
}

interface InspectionResultInsightsScreenProps {
  lookups: InspectionResultLookupSources;
}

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

const withFilters = (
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

/** 「보기」 — 검사 결과(목록 · 상세, 기본) | 불량 분석. 주소 `view=analysis` 로 남긴다. */
type View = 'results' | 'analysis';
const VIEWS: readonly View[] = ['results', 'analysis'];
const readView = (params: URLSearchParams): View =>
  params.get('view') === 'analysis' ? 'analysis' : 'results';

const selectedResult = (params: URLSearchParams): number | null => {
  const raw = params.get('selected');
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id >= 1 ? id : null;
};

export const InspectionResultInsightsScreen = ({
  lookups,
}: InspectionResultInsightsScreenProps) => {
  const [searchParams, setSearchParams] = useSearchParams();
  /*
   * 조건 없이 들어오면 기간을 오늘로 채운다(사용자 지시 · #217). 주소에 기간 · LOT 이 이미 있으면(다른 화면에서 건 연결 ·
   * 새로 고침) 그대로 둔다. 기록을 늘리지 않게 주소를 바꿔 끼운다.
   */
  useEffect(() => {
    if (searchParams.has('from') || searchParams.has('to') || searchParams.has('lot')) return;
    setSearchParams((current) => withFilters(current, todayFilters()), { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 처음 열 때 한 번만 채운다.
  }, []);
  /* 검사 결과 목록 | 상세 배치 — 검사 조회·판정과 같은 좌우 · 상하 고름과 막대(사용자 2026-12-07 개편 안 A). */
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:inspection-results:split:v2', 0.6);
  const layout = useSplitOrientation('omf-mes:inspection-results:split-orientation');
  /* 요약 제목 줄 오른쪽 끝 [좌우 | 상하] [목록 접기 | 상세 접기](사용자 지시 2026-12-04 — 다른 목록 · 상세 화면과 같다). */
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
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
  const filters = filterState.filters;
  const queriesEnabled = filterState.kind === 'VALID';
  const insightsReady = queriesEnabled && filters.from !== '' && filters.to !== '';
  const options = {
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
  const sort = readInspectionResultSort(searchParams);
  const page = readInspectionResultPage(searchParams);
  const pageSize = readInspectionResultPageSize(searchParams);
  const selected = selectedResult(searchParams);
  const update = (key: string, value: string | null, clearSelection = true): void => {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (value === null) next.delete(key);
      else next.set(key, value);
      if (clearSelection) next.delete('selected');
      return next;
    });
  };

  const view = readView(searchParams);
  /* 보기 칸은 조회 상자 맨 앞 — 폐기 품의 · 생산 창고 보충의 보기 단추와 같은 모양(사용자 2026-12-07 개편 안 A). */
  const viewSwitch = (
    <div className="field-cell replenishment-view-switch">
      <span className="field-label" aria-hidden="true">
        {t.filter.viewLabel}
      </span>
      <Segmented
        label={t.filter.viewsLabel}
        options={VIEWS.map((value) => ({ value, label: t.filter.views[value] }))}
        value={view}
        onChange={(next) => update('view', next === 'analysis' ? 'analysis' : null)}
      />
    </div>
  );

  return (
    <section className="inspection-results-workspace" aria-label={t.title}>
      <section ref={aboveRef} className="pane inspection-results-pane" aria-label={t.filter.pane}>
        <InspectionInsightFilterBar
          appliedFilters={filters}
          options={options}
          viewSwitch={viewSwitch}
          onSearch={(next) => setSearchParams((current) => withFilters(current, next))}
          defaults={todayFilters()}
          onReset={() => setSearchParams((current) => withFilters(current, todayFilters()))}
        />
      </section>
      {view === 'analysis' ? (
        insightsReady ? (
          <>
            {/* 추이는 검교정 만료 장비 측정도 센다 — 섞였으면 목록 보기와 같은 알림 한 줄. */}
            {filters.calibrationExpired === '' && filters.lotNo.trim() === '' && (
              <CalibrationNotice
                filters={filters}
                queriesEnabled={queriesEnabled}
                onViewExpiredCalibration={() =>
                  setSearchParams((current) =>
                    withFilters(current, { ...filters, calibrationExpired: 'only' }),
                  )
                }
              />
            )}
            <DefectAnalysis filters={filters} queriesEnabled={queriesEnabled} />
          </>
        ) : (
          /* 기간 없이(LOT 만으로) 조회하면 집계를 하지 않는다 — 아이콘 + 한 줄(사용자 시안 · omf-all-around#217). */
          <section className="pane inspection-results-pane inspection-results-empty-pane">
            <EmptyState
              size="sm"
              icon={<Icon name="bar_chart" size={32} />}
              title={queriesEnabled ? t.tabs.needsPeriod : t.tabs.notReady}
            />
          </section>
        )
      ) : (
        <div
          ref={splitRef}
          className={`po-board-split inspection-split inspection-results-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
          style={{ ...split.style, ...layout.style }}
          data-left-collapsed={split.collapsed ? 'true' : undefined}
        >
          <ResultOverview
            collapse={listCollapse}
            filters={filters}
            queriesEnabled={queriesEnabled}
            validationPending={filterState.kind === 'PENDING'}
            sort={sort}
            page={page}
            labels={{ item: lookups.item, judgment: lookups.judgment }}
            onSortChange={(next: InspectionResultSort) => {
              setSearchParams((current) => {
                const params = new URLSearchParams(current);
                params.set('sort', next);
                params.delete('page');
                params.delete('selected');
                return params;
              });
            }}
            onPageChange={(next) => update('page', String(next))}
            pageSize={pageSize}
            onPageSizeChange={(size) =>
              setSearchParams((current) => {
                const params = new URLSearchParams(current);
                params.set('size', String(size));
                params.delete('page');
                params.delete('selected');
                return params;
              })
            }
            selectedId={selected}
            scrollX={layout.orientation === 'row'}
            onSelectResult={(id) => update('selected', String(id), false)}
            onViewExpiredCalibration={() =>
              setSearchParams((current) =>
                withFilters(current, { ...filters, calibrationExpired: 'only' }),
              )
            }
          />
          <PaneSplitter
            label={hubText.splitter}
            ratio={split.ratio}
            onChange={split.commit}
            onReset={split.reset}
            collapse={listCollapse}
          />
          {layout.orientation === 'column' && (
            <PaneHeightSplitter
              label={hubText.heightSplitter}
              height={layout.listHeight}
              onChange={layout.changeListHeight}
              onReset={layout.resetListHeight}
              collapse={listCollapse}
            />
          )}
          {/* 오른쪽 상세 — 고르기 전에는 안내(검사 조회·판정과 같은 모양). 종전 팝업을 이 자리로 옮겼다. */}
          <section
            className="pane inspection-results-pane inspection-results-detail-pane"
            aria-label={t.overview.detailPane}
          >
            {queriesEnabled && selected !== null ? (
              <ResultDetail
                key={selected}
                inspectionResultId={selected}
                labels={{ item: lookups.item, judgment: lookups.judgment }}
              />
            ) : (
              <EmptyState
                size="sm"
                icon={
                  <span className="inspection-standard-empty-icon">
                    <Icon name="layers" size={20} />
                  </span>
                }
                title={t.overview.pickResult}
                description={t.overview.pickResultHint}
              />
            )}
          </section>
        </div>
      )}
    </section>
  );
};
