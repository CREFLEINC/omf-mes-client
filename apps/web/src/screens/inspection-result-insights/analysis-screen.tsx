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

const AnalysisBoard = ({
  filters,
  lookups,
  onViewExpiredCalibration,
  filterBar,
}: AnalysisBoardProps) => {
  const [pickedDay, setPickedDay] = useState<string | null>(null);
  const [group, setGroup] = useState<DistributionGroup>('defectCode');
  const [pickedKey, setPickedKey] = useState<string | null>(null);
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
  const scoped = pickedDay === null ? filters : { ...filters, from: pickedDay, to: pickedDay };
  const iqcOnly = filters.inspectionTypeCode === 'IQC';
  const distribution = useDefectDistribution(scoped, group, filters.inspectionTypeCode, !iqcOnly);
  const rows = toDistributionRows(distribution.data?.nodes ?? [], group);
  const pickedRow = rows.find((row) => row.key === pickedKey) ?? null;

  return (
    <>
      <div ref={aboveRef as RefObject<HTMLDivElement>} className="inspection-results-above">
        {filterBar}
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
              enabled
            />
          )}
        </section>
      </div>
    </>
  );
};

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
