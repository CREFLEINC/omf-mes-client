import { AlertBanner, Breadcrumb, Button, PageHeader, SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import { Navigate, useSearchParams } from 'react-router';

import { usePageHub } from '../../patterns/page-hub';
import { DefectAnalysisScreen } from './analysis-screen';
import { DEFECT_ANALYSIS_PATH, type InsightTab } from './conditions';
import {
  useInspectionItemLookup,
  useInspectionProcessLookup,
  useInspectionTypeLookup,
  useOverallJudgmentLookup,
} from './lookups';
import { InspectionResultInsightsScreen } from './screen';

const t = messages.inspectionResultInsights;

/** 옛 주소 `?view=analysis` 가 새 탭으로 가져갈 조건 — 분석이 쓰는 것만. */
const ANALYSIS_KEYS = ['from', 'to', 'type', 'item', 'process', 'calibration', 'rounds'] as const;

const InsightsPage = ({ tab }: { tab: InsightTab }) => {
  const inspectionType = useInspectionTypeLookup();
  const judgment = useOverallJudgmentLookup();
  const item = useInspectionItemLookup();
  const process = useInspectionProcessLookup();
  const lookups = { inspectionType, item, process, judgment };
  const all = [inspectionType, judgment, item, process];
  const failed = all.filter((lookup) => lookup.isError);
  const hub = usePageHub();
  const [searchParams] = useSearchParams();
  const title = tab === 'analysis' ? t.tabs.paneTitle : t.title;

  /* 「불량 분석」은 보기 단추에서 탭으로 옮겼다(사용자 지시 2026-12-09) — 옛 주소는 새 탭으로 넘긴다. */
  if (tab === 'results' && searchParams.get('view') === 'analysis') {
    const next = new URLSearchParams();
    for (const key of ANALYSIS_KEYS) {
      const value = searchParams.get(key);
      if (value !== null) next.set(key, value);
    }
    return <Navigate replace to={{ pathname: DEFECT_ANALYSIS_PATH, search: next.toString() }} />;
  }

  return (
    <div className="screen inspection-results-screen">
      {/* 탭 묶음 안이면 탭 막대가 화면 이름을 말한다 — 경로·제목을 세우지 않는다(omf-all-around#210). */}
      {hub === null && (
        <PageHeader
          title={title}
          breadcrumb={
            <Breadcrumb
              items={[{ label: t.breadcrumbRoot }, { label: title }]}
              aria-label={messages.common.shell.breadcrumb}
            />
          }
        />
      )}
      {all.some((lookup) => lookup.isLoading) && (
        <div role="status" aria-label={t.page.preparing}>
          <SkeletonText lines={1} />
        </div>
      )}
      {failed.length > 0 && (
        <div className="banner-slot">
          <AlertBanner
            variant="error"
            title={t.page.lookupFailed}
            action={
              <Button
                size="sm"
                variant="outlined"
                onClick={() => failed.forEach((lookup) => lookup.refetch())}
              >
                {t.page.lookupRetry}
              </Button>
            }
          />
        </div>
      )}
      {tab === 'analysis' ? (
        <DefectAnalysisScreen lookups={lookups} />
      ) : (
        <InspectionResultInsightsScreen lookups={lookups} />
      )}
    </div>
  );
};

export const InspectionResultInsightsPage = () => <InsightsPage tab="results" />;

/** 「불량 분석」 탭 — 불량률 추이 · 불량 분포. 권한은 검사 실적·결과(W-03-05)를 따른다. */
export const DefectAnalysisPage = () => <InsightsPage tab="analysis" />;
