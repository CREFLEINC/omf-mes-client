import { SkeletonText } from '@crefle/web-ui';
import { messages } from '@omf-mes/i18n';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useSearchParams } from 'react-router';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { readSelectedNonconformanceId } from './filters';
import { useNonconformanceDetail } from './queries';
import type { Nonconformance } from './types';

const IQC_PATH = '/logistics/iqc-inspection';
const OQC_PATH = '/shipment/oqc-inspection';
const OQC_KIND_KEY = 'kind';
const OQC_KIND_REQUEST = 'request';
const PENDING_ONLY_OFF = '0';
const OPENED_FROM_ANY = '2000-01-01T00:00:00.000Z';

const readId = (value: string | null): number | null =>
  value !== null && /^[1-9]\d*$/.test(value) ? Number(value) : null;

const Loading = () => (
  <div role="status" aria-label={messages.dispositionDecision.detail.loading}>
    <SkeletonText lines={3} />
  </div>
);

const query = (entries: Record<string, string>): string =>
  `?${new URLSearchParams(entries).toString()}`;

const requestPath = (nonconformance: Nonconformance | null, itemId: number | null): string =>
  `${OQC_PATH}${query({
    [OQC_KIND_KEY]: OQC_KIND_REQUEST,
    ...(nonconformance === null
      ? {}
      : { nonconformanceId: String(nonconformance.nonconformanceId) }),
    ...(itemId === null ? {} : { item: String(itemId) }),
  })}`;

const ToNonconformance = ({
  nonconformance,
  itemId,
}: {
  nonconformance: Nonconformance;
  itemId: number | null;
}) => {
  const { client } = useApiClient();
  const requestId =
    nonconformance.returnStockTransferId == null
      ? (nonconformance.inspectionRequestId ?? null)
      : null;
  const request = useQuery({
    queryKey: ['disposition-decision', 'legacy-request', requestId],
    enabled: requestId !== null,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/inspection-requests/{inspectionRequestId}', {
          params: { path: { inspectionRequestId: requestId as number } },
          signal,
        }),
      ),
  });
  if (requestId === null || request.isError)
    return <Navigate to={requestPath(nonconformance, itemId)} replace />;
  if (request.data === undefined) return <Loading />;
  const path = request.data.inspectionTypeCode === 'IQC' ? IQC_PATH : OQC_PATH;
  const params: Record<string, string> =
    itemId === null
      ? { ir: String(requestId), pd: PENDING_ONLY_OFF }
      : { it: String(itemId), pd: PENDING_ONLY_OFF };
  return <Navigate to={`${path}${query(params)}`} replace />;
};

const ByNonconformance = ({ nonconformanceId }: { nonconformanceId: number }) => {
  const detail = useNonconformanceDetail(nonconformanceId);
  if (detail.isError)
    return (
      <Navigate
        to={`${OQC_PATH}${query({ [OQC_KIND_KEY]: OQC_KIND_REQUEST, nonconformanceId: String(nonconformanceId) })}`}
        replace
      />
    );
  if (detail.data === undefined) return <Loading />;
  return <ToNonconformance nonconformance={detail.data} itemId={null} />;
};

const ByItem = ({ itemId }: { itemId: number }) => {
  const { client } = useApiClient();
  const latest = useQuery({
    queryKey: ['disposition-decision', 'legacy-item', itemId],
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/quality/nonconformances', {
          params: {
            query: {
              itemId,
              openedFrom: OPENED_FROM_ANY,
              openedTo: new Date(Date.now() + 86_400_000).toISOString(),
              page: 1,
              size: 1,
            },
          },
          signal,
        }),
      ),
  });
  if (latest.isError) return <Navigate to={requestPath(null, itemId)} replace />;
  if (latest.data === undefined) return <Loading />;
  const first = latest.data.items[0];
  if (first === undefined) return <Navigate to={requestPath(null, itemId)} replace />;
  return <ToNonconformance nonconformance={first as Nonconformance} itemId={itemId} />;
};

export const DispositionLegacyRedirect = () => {
  const [params] = useSearchParams();
  const nonconformanceId = readSelectedNonconformanceId(params);
  if (nonconformanceId !== null) return <ByNonconformance nonconformanceId={nonconformanceId} />;
  const itemId = readId(params.get('item'));
  if (itemId !== null) return <ByItem itemId={itemId} />;
  return <Navigate to={IQC_PATH} replace />;
};
