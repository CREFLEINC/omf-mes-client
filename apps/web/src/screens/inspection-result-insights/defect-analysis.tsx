import { AlertBanner, Button, type Column, EmptyState, Icon, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useState, type Ref } from 'react';

import { ManagedTable } from '../../patterns/managed-table';
import { Select } from '../../patterns/select';
import type { InspectionInsightFilters } from './filters';
import { useDefectDistribution, type DefectDistribution } from './queries';
import type { DistributionGroup } from './request-queries';
import { AggregationBasis } from './aggregation-basis';
import { RefreshStatus } from './refresh-status';
import { TrendPanels } from './trend-panels';

const t = messages.inspectionResultInsights.tabs;
type Node = DefectDistribution['nodes'][number];
const EMPTY = '—';
const GROUP_OPTIONS = [
  { value: 'defectCode', label: t.groups.defectCode },
  { value: 'occurrenceProcess', label: t.groups.occurrenceProcess },
  { value: 'detectionProcess', label: t.groups.detectionProcess },
];

interface DefectAnalysisProps {
  filters: InspectionInsightFilters;
  queriesEnabled?: boolean;
  /** 두 카드를 창 바닥까지 채우려고 화면이 윗변을 재는 자리(`useFitToViewport`). */
  gridRef?: Ref<HTMLDivElement>;
}

/**
 * 「불량 분석」 보기 — 불량률 추이 | 불량 분포를 한 화면에 나란히(사용자 2026-12-07 개편 안 A). 종전에는 목록 오른쪽 창의 탭 둘이었고
 * 요약 유형 탭을 몰래 따라갔다 — 이제 조회 줄 조건(검사 유형 포함)을 그대로 쓴다.
 */
export const DefectAnalysis = ({
  filters,
  queriesEnabled = true,
  gridRef,
}: DefectAnalysisProps) => {
  const sourceAxisCode = filters.inspectionTypeCode;
  const [group, setGroup] = useState<DistributionGroup>('defectCode');
  /*
   * 불량 기록의 출처(현장 · 공정검사 · 출하검사 · 수리 · 클레임)에 수입검사가 없어 서버가 수입검사만 거르지 못한다 —
   * 걸러도 전체 불량이 온다(실검증 DB 실측 2026-11-02). 표 대신 안내를 둔다(사용자 결정).
   */
  const iqcOnly = sourceAxisCode === 'IQC';
  const distribution = useDefectDistribution(
    filters,
    group,
    sourceAxisCode,
    queriesEnabled && !iqcOnly,
  );
  const retry = (refetch: () => Promise<unknown>) => (
    <Button size="sm" variant="outlined" onClick={() => void refetch()}>
      {t.retry}
    </Button>
  );
  const parentLabels = new Map(
    distribution.data?.nodes.map((node) => [node.defectCodeId, node.label]) ?? [],
  );
  const columns: Column<Node>[] = [
    {
      key: 'category',
      header: t.columns.category,
      align: 'start',
      width: '220px',
      render: (node) =>
        node.parentDefectCodeId === undefined
          ? node.label
          : (parentLabels.get(node.parentDefectCodeId) ?? EMPTY),
    },
    {
      key: 'detail',
      header: t.columns.detail,
      align: 'start',
      width: '220px',
      render: (node) => (node.parentDefectCodeId === undefined ? EMPTY : node.label),
    },
    { key: 'recordCount', header: t.columns.recordCount, align: 'end', width: '100px' },
    { key: 'defectQty', header: t.columns.defectQty, align: 'end', width: '120px' },
    {
      key: 'share',
      header: t.columns.share,
      align: 'end',

      width: '100px',
      /* 비중은 소수 한 자리(서버 원값은 긴 소수 · 사용자 실검증 2026-10-30). */
      render: (node) => (node.share === undefined ? EMPTY : `${node.share.toFixed(1)}%`),
    },
  ];
  const duplicateWarning =
    group === 'occurrenceProcess' ||
    group === 'detectionProcess' ||
    distribution.data?.nodes.some((node) => node.duplicateRisk === true) === true;
  const distributionContent = iqcOnly ? (
    <section className="inspection-results-analysis" aria-label={t.distributionPane}>
      <p className="iqc-inspection-action-note" data-tone="info" role="status">
        <Icon name="info" size={14} aria-hidden />
        {t.iqcDistributionUnavailable}
      </p>
    </section>
  ) : (
    <section className="inspection-results-analysis" aria-label={t.distributionPane}>
      <div className="field-cell wide-select inspection-results-distribution-field">
        <span className="field-label">{t.groupBy}</span>
        <Select
          aria-label={t.groupBy}
          value={group}
          options={GROUP_OPTIONS}
          onChange={(value) => setGroup(value as DistributionGroup)}
        />
      </div>
      {/* 모집단 · 불량 원천 안내는 뺐다(사용자 2026-10-30). 공정별 중복 계상 경고는 그대로다. */}
      {duplicateWarning && (
        <div className="inspection-results-banner-stack">
          <AlertBanner variant="warning">{t.duplicateWarning}</AlertBanner>
        </div>
      )}
      {distribution.isPending && <SkeletonText lines={3} />}
      {distribution.isError && (
        <AlertBanner variant="error" title={t.failed} action={retry(distribution.refetch)} />
      )}
      {!distribution.isError && distribution.data !== undefined && (
        <>
          {/* 검사 결과 목록과 같은 표 — 대분류 · 상세는 왼쪽, 수는 오른쪽(표 정렬 규칙 2026-12-05). */}
          <ManagedTable
            storageKey="omf-mes:inspection-results:columns:distribution"
            className="inspection-results-table"
            caption={t.caption}
            columns={columns}
            rows={[...distribution.data.nodes]}
            getRowId={(node) => String(node.defectCodeId)}
            empty={<EmptyState size="sm" title={t.empty} />}
          />
        </>
      )}
    </section>
  );
  return (
    <div ref={gridRef} className="inspection-results-analysis-grid">
      <section className="pane inspection-results-pane" aria-label={t.trend}>
        <div className="po-board-list-head inspection-results-pane-head">
          <h2 className="pane-title">{t.trend}</h2>
          <AggregationBasis />
          <RefreshStatus />
        </div>
        <TrendPanels filters={filters} enabled={queriesEnabled} />
      </section>
      <section className="pane inspection-results-pane" aria-label={t.distribution}>
        <div className="po-board-list-head inspection-results-pane-head">
          <h2 className="pane-title">{t.distribution}</h2>
        </div>
        {distributionContent}
      </section>
    </div>
  );
};
