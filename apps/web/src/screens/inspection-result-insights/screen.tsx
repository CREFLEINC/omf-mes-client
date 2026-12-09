import { EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { PaneSplitter, useFitToViewport, usePaneSplit } from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import {
  todayFilters,
  useInsightConditions,
  type InspectionResultLookupSources,
} from './conditions';
import { InspectionInsightFilterBar } from './filter-bar';
import {
  readInspectionResultPage,
  readInspectionResultPageSize,
  readInspectionResultSort,
  type InspectionResultSort,
} from './filters';
import { ResultDetail } from './result-detail';
import { ResultOverview } from './result-overview';

const t = messages.inspectionResultInsights;
const hubText = messages.common.inspectionHub;
export type { InspectionResultLookupSources };

interface InspectionResultInsightsScreenProps {
  lookups: InspectionResultLookupSources;
}

const selectedResult = (params: URLSearchParams): number | null => {
  const raw = params.get('selected');
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id >= 1 ? id : null;
};

export const InspectionResultInsightsScreen = ({
  lookups,
}: InspectionResultInsightsScreenProps) => {
  const {
    searchParams,
    setSearchParams,
    filterState,
    filters,
    queriesEnabled,
    options,
    search,
    reset,
  } = useInsightConditions(lookups, 'results');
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

  return (
    <section className="inspection-results-workspace" aria-label={t.title}>
      <section ref={aboveRef} className="pane inspection-results-pane" aria-label={t.filter.pane}>
        <InspectionInsightFilterBar
          appliedFilters={filters}
          options={options}
          onSearch={search}
          defaults={todayFilters()}
          onReset={reset}
        />
      </section>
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
          onViewExpiredCalibration={() => search({ ...filters, calibrationExpired: 'only' })}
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
    </section>
  );
};
