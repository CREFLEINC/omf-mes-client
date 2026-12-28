import type { InspectionResultSummaryForward } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { splitJudgmentReason } from '../parts-iqc-inspection/judgment-reason';

const t = messages.oqcInspection.result.judgmentChange;

/** 불합격 항목이 있는데 합격으로 판정한 결과의 사유. 의뢰의 결과 요약에는 비고가 없어 결과마다 읽는다. */
export const ShipmentChangeReasons = ({
  results,
}: {
  results: readonly InspectionResultSummaryForward[];
}) => {
  const { client } = useApiClient();
  const accepted = results.filter((result) => result.overallJudgmentCode === 'ACCEPTED');
  const details = useQueries({
    queries: accepted.map(({ inspectionResultId, versionNo }) => ({
      queryKey: ['oqc-shipment', 'change-reason', inspectionResultId, versionNo] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        runRequest(() =>
          client.GET('/quality/inspection-results/{inspectionResultId}', {
            params: { path: { inspectionResultId } },
            signal,
          }),
        ),
    })),
  });

  return accepted.map((result, index) => {
    const { reason } = splitJudgmentReason(details[index]?.data?.remarks);
    return reason === '' ? null : (
      <p key={result.inspectionResultId} className="field-note">
        {t.recordedOf(result.seqNo, reason)}
      </p>
    );
  });
};
