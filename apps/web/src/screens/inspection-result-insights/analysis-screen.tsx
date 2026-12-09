import { EmptyState, Icon } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import type { RefObject } from 'react';

import { useFitToViewport } from '../../patterns/po-board';
import {
  todayFilters,
  useInsightConditions,
  type InspectionResultLookupSources,
} from './conditions';
import { DefectAnalysis } from './defect-analysis';
import { InspectionInsightFilterBar } from './filter-bar';
import { CalibrationNotice } from './summary-panels';

const t = messages.inspectionResultInsights;

interface DefectAnalysisScreenProps {
  lookups: InspectionResultLookupSources;
}

/**
 * 「불량 분석」 탭 — 불량률 추이 | 불량 분포(사용자 지시 2026-12-09). 종전에는 검사 결과 화면 조회 줄의 「보기」 단추로 바꿔 봤다.
 * 조회 줄에는 분석이 쓰는 조건만 둔다 — 판정 · LOT 번호 칸은 없다.
 */
export const DefectAnalysisScreen = ({ lookups }: DefectAnalysisScreenProps) => {
  const { filters, queriesEnabled, options, search, reset } = useInsightConditions(
    lookups,
    'analysis',
  );
  const ready = queriesEnabled && filters.from !== '' && filters.to !== '';
  /* 두 카드가 창 바닥까지 닿고 넘치는 내용은 카드 안에서 구른다 — 검사 결과 탭의 목록 | 상세와 같다(사용자 지시 2026-12-09). */
  const { splitRef, aboveRef } = useFitToViewport(ready ? 'ready' : 'empty');

  return (
    <section className="inspection-results-workspace" aria-label={t.tabs.paneTitle}>
      {/* 조회 상자와 알림 줄을 한 상자로 — 알림이 늦게 붙어 카드가 내려가면 윗변을 다시 잰다. */}
      <div ref={aboveRef as RefObject<HTMLDivElement>} className="inspection-results-above">
        <section className="pane inspection-results-pane" aria-label={t.filter.analysisPane}>
          <InspectionInsightFilterBar
            tab="analysis"
            appliedFilters={filters}
            options={options}
            onSearch={search}
            defaults={todayFilters()}
            onReset={reset}
          />
        </section>
        {/* 추이는 검교정 만료 장비 측정도 센다 — 섞였으면 검사 결과 목록과 같은 알림 한 줄. */}
        {ready && filters.calibrationExpired === '' && (
          <CalibrationNotice
            filters={filters}
            queriesEnabled={queriesEnabled}
            onViewExpiredCalibration={() => search({ ...filters, calibrationExpired: 'only' })}
          />
        )}
      </div>
      {ready ? (
        <DefectAnalysis gridRef={splitRef} filters={filters} queriesEnabled={queriesEnabled} />
      ) : (
        /* 주소의 기간 · 코드가 맞지 않으면 집계를 하지 않는다 — 아이콘 + 한 줄(사용자 시안 · omf-all-around#217). */
        <section className="pane inspection-results-pane inspection-results-empty-pane">
          <EmptyState
            size="sm"
            icon={<Icon name="bar_chart" size={32} />}
            title={queriesEnabled ? t.tabs.needsPeriod : t.tabs.notReady}
          />
        </section>
      )}
    </section>
  );
};
