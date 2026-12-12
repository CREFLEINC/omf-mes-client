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
