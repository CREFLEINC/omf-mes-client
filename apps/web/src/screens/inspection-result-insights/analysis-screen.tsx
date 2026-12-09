import { EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type ReactNode, type RefObject } from 'react';

import { PaneSplitter, useFitToViewport, usePaneSplit } from '../../patterns/po-board';
import { PaneHeightSplitter, useSplitOrientation } from '../../patterns/split-orientation';
import {
  defaultFilters,
  useInsightConditions,
  type InspectionResultLookupSources,
} from './conditions';
import { DefectDistributionList } from './defect-analysis';
import { DefectRecordsDetail } from './defect-records';
import { toDistributionRows } from './distribution-rows';
import { InspectionInsightFilterBar } from './filter-bar';
import type { InspectionInsightFilters } from './filters';
import { useDefectDistribution } from './queries';
import type { DistributionGroup } from './request-queries';
import { CalibrationNotice } from './summary-panels';
import { TrendStrip } from './trend-panels';

const t = messages.inspectionResultInsights;
const hubText = messages.common.inspectionHub;

interface DefectAnalysisScreenProps {
  lookups: InspectionResultLookupSources;
}

interface AnalysisBoardProps {
  filters: InspectionInsightFilters;
  lookups: InspectionResultLookupSources;
  onViewExpiredCalibration: () => void;
  filterBar: ReactNode;
}

/**
 * 조회한 조건 하나의 분석 판 — 위 추이 한 줄, 아래 불량 분포 목록 | 고른 불량의 기록(사용자 2026-12-09 개선안 A + C).
 * 고른 날 · 묶음 기준 · 고른 불량은 이 판이 들고 있다 — 조건을 다시 조회하면 판이 새로 서서 모두 처음으로 돌아간다.
 */
const AnalysisBoard = ({
  filters,
  lookups,
  onViewExpiredCalibration,
  filterBar,
}: AnalysisBoardProps) => {
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [group, setGroup] = useState<DistributionGroup>('defectCode');
  const [pickedKey, setPickedKey] = useState<string | null>(null);
  /* 두 구획이 창 바닥까지 닿고 넘치는 내용은 구획 안에서 구른다 — 검사 결과 탭의 목록 | 상세와 같다. */
  const { splitRef, aboveRef } = useFitToViewport();
  const split = usePaneSplit('omf-mes:defect-analysis:split', 0.5);
  const layout = useSplitOrientation('omf-mes:defect-analysis:split-orientation');
  const listCollapse = {
    collapsed: split.collapsed,
    onToggle: split.toggleCollapsed,
    collapseLabel: hubText.listCollapse,
    expandLabel: hubText.listExpand,
    detail: split.detail,
    layout: layout.control,
  };
  /* 날을 고르면 분포 · 기록은 그 하루만 본다. 추이는 늘 기간 전체다. */
  const scoped = pickedDay === null ? filters : { ...filters, from: pickedDay, to: pickedDay };
  /*
   * 불량 기록의 출처에 수입검사가 없어 서버가 수입검사만 거르지 못한다 — 걸러도 전체 불량이 온다(실검증 DB 실측 2026-11-02).
   * 표 대신 안내를 둔다(사용자 결정).
   */
  const iqcOnly = filters.inspectionTypeCode === 'IQC';
  const distribution = useDefectDistribution(scoped, group, filters.inspectionTypeCode, !iqcOnly);
  const rows = toDistributionRows(distribution.data?.nodes ?? [], group);
  const pickedRow = rows.find((row) => row.key === pickedKey) ?? null;

  return (
    <>
      {/* 조회 상자 · 알림 줄 · 추이를 한 상자로 — 알림이 늦게 붙거나 표로 바꿔 높이가 달라지면 아래 구획의 윗변을 다시 잰다. */}
      <div ref={aboveRef as RefObject<HTMLDivElement>} className="inspection-results-above">
        {filterBar}
        {/* 추이는 검교정 만료 장비 측정도 센다 — 섞였으면 검사 결과 목록과 같은 알림 한 줄. */}
        {filters.calibrationExpired === '' && (
          <CalibrationNotice
            filters={filters}
            queriesEnabled
            onViewExpiredCalibration={onViewExpiredCalibration}
          />
        )}
        <TrendStrip
          filters={filters}
          enabled
          pickedDay={pickedDay}
          onPickDay={(day) => {
            setPickedDay(day);
            setPickedKey(null);
          }}
        />
      </div>
      <div
        ref={splitRef}
        className={`po-board-split inspection-split inspection-results-split${layout.orientation === 'column' ? ' is-stacked' : ''}`}
        style={{ ...split.style, ...layout.style }}
        data-left-collapsed={split.collapsed ? 'true' : undefined}
      >
        <DefectDistributionList
          distribution={distribution}
          rows={rows}
          iqcOnly={iqcOnly}
          group={group}
          onGroupChange={(next) => {
            setGroup(next);
            setPickedKey(null);
          }}
          pickedDay={pickedDay}
          onClearDay={() => {
            setPickedDay(null);
            setPickedKey(null);
          }}
          pickedKey={pickedRow === null ? null : pickedKey}
          onPick={setPickedKey}
          collapse={listCollapse}
          scrollX={layout.orientation === 'row'}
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
        {/* 오른쪽 — 고른 불량의 기록. 고르기 전에는 안내(검사 결과 탭과 같은 모양). */}
        <section
          className="pane inspection-results-pane inspection-results-detail-pane"
          aria-label={t.analysis.detailPane}
        >
          {pickedRow === null ? (
            <EmptyState
              size="sm"
              icon={
                <span className="inspection-standard-empty-icon">
                  <Icon name="layers" size={20} />
                </span>
              }
              title={t.analysis.pickDefect}
              description={t.analysis.pickDefectHint}
            />
          ) : (
            <DefectRecordsDetail
              key={pickedRow.key}
              row={pickedRow}
              filters={scoped}
              period={{ from: filters.from, to: filters.to }}
              group={group}
              process={lookups.process}
              enabled
            />
          )}
        </section>
      </div>
    </>
  );
};

/**
 * 「불량 분석」 탭(사용자 지시 2026-12-09). 종전에는 검사 결과 화면 조회 줄의 「보기」 단추로 바꿔 봤다.
 * 조회 줄에는 분석이 쓰는 조건만 둔다 — 판정 · LOT 번호 칸은 없다.
 */
export const DefectAnalysisScreen = ({ lookups }: DefectAnalysisScreenProps) => {
  const { filters, queriesEnabled, options, search, reset } = useInsightConditions(
    lookups,
    'analysis',
  );
  const ready = queriesEnabled && filters.from !== '' && filters.to !== '';
  const filterBar = (
    <section className="pane inspection-results-pane" aria-label={t.filter.analysisPane}>
      <InspectionInsightFilterBar
        tab="analysis"
        appliedFilters={filters}
        options={options}
        onSearch={search}
        defaults={defaultFilters('analysis')}
        onReset={reset}
      />
    </section>
  );

  return (
    <section className="inspection-results-workspace" aria-label={t.tabs.paneTitle}>
      {ready ? (
        <AnalysisBoard
          key={JSON.stringify(filters)}
          filters={filters}
          lookups={lookups}
          onViewExpiredCalibration={() => search({ ...filters, calibrationExpired: 'only' })}
          filterBar={filterBar}
        />
      ) : (
        <>
          {filterBar}
          {/* 주소의 기간 · 코드가 맞지 않으면 집계를 하지 않는다 — 아이콘 + 한 줄(사용자 시안 · omf-all-around#217). */}
          <section className="pane inspection-results-pane inspection-results-empty-pane">
            <EmptyState
              size="sm"
              icon={<Icon name="bar_chart" size={32} />}
              title={queriesEnabled ? t.tabs.needsPeriod : t.tabs.notReady}
            />
          </section>
        </>
      )}
    </section>
  );
};
