import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest, toApiError } from '../../patterns/request';
import { QueueLoadErrorBanner } from './load-error-banner';
import { oqcInspectionKeys } from './queries';
import { ReplacedDispositions } from './replaced-dispositions';

const OPENED_FROM_ANY = '2000-01-01T00:00:00.000Z';
const DAY_MS = 86_400_000;
const PAGE_SIZE = 100;

export const LotDispositions = ({ inspectionRequestId }: { inspectionRequestId: number }) => {
  const { client } = useApiClient();
  const nonconformances = useQuery({
    queryKey: oqcInspectionKeys.nonconformances(inspectionRequestId),
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/nonconformances', {
          params: {
            query: {
              inspectionRequestId,
              openedFrom: OPENED_FROM_ANY,
              openedTo: new Date(Date.now() + DAY_MS).toISOString(),
              page: 1,
              size: PAGE_SIZE,
            },
          },
          signal,
        }),
      ),
  });

  if (nonconformances.isError)
    return (
      <QueueLoadErrorBanner
        error={toApiError(nonconformances.error)}
        onRetry={() => void nonconformances.refetch()}
      />
    );
  return <ReplacedDispositions nonconformances={nonconformances.data?.items ?? []} />;
};
