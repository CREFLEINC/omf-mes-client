import { AlertBanner, Button } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';

import type { InspectionInsightFilters } from './filters';
import { useInspectionSummary } from './queries';

const t = messages.inspectionResultInsights.summary;
const allLabel = t.allTab;

interface CalibrationNoticeProps {
  filters: InspectionInsightFilters;
  queriesEnabled: boolean;
  onViewExpiredCalibration: () => void;
}

/**
 * 검교정 만료 장비로 잰 결과가 조회에 섞였을 때의 알림 한 줄(목록 위).
 * KPI 카드 · 유형별 요약 탭은 뺐다(사용자 2026-12-07 개편 안 A) — 요약 조회는 이 건수를 세는 데만 쓴다.
 * 조회에 실패하거나 0건이면 아무것도 그리지 않는다(목록 쪽 오류 알림이 따로 있다).
 */
export const CalibrationNotice = ({
  filters,
  queriesEnabled,
  onViewExpiredCalibration,
}: CalibrationNoticeProps) => {
  const summary = useInspectionSummary(filters, queriesEnabled);
  const count = summary.data?.calibrationExpiredCount ?? 0;
  if (count <= 0) return null;
  const label =
    messages.inspectionResultInsights.inspectionTypes[
      filters.inspectionTypeCode as keyof typeof messages.inspectionResultInsights.inspectionTypes
    ] ?? allLabel;

  return (
    <AlertBanner
      variant="warning"
      title={t.calibrationExpiredIncluded(label, count)}
      action={
        <Button size="sm" variant="outlined" onClick={onViewExpiredCalibration}>
          {t.viewCalibrationExpired}
        </Button>
      }
    >
      {t.calibrationExpiredDetail}
    </AlertBanner>
  );
};
