import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../../patterns/api-context';
import { PAGE_SIZE } from '../../../patterns/fetch-all-pages';
import { runRequest } from '../../../patterns/request';

type MaterialIssueRequest = components['schemas']['MaterialIssueRequest'];

export interface ReleaseMaterialRequests {
  state: 'pending' | 'failed' | 'ready';
  requests: MaterialIssueRequest[];
  missingCount: number;
}

const NOTHING: ReleaseMaterialRequests = { state: 'ready', requests: [], missingCount: 0 };

const workOrderIdsOf = (request: MaterialIssueRequest): number[] =>
  (request.demandWorkOrders ?? []).map((workOrder) => workOrder.workOrderId);

export const useReleaseMaterialRequests = (
  plantId: number | null,
  releasedIds: readonly number[],
  shortIds: readonly number[],
): ReleaseMaterialRequests => {
  const { client } = useApiClient();
  const result = useQuery({
    queryKey: ['work-orders', 'release-material-requests', plantId, ...releasedIds],
    enabled: releasedIds.length > 0,
    retry: false,
    staleTime: 0,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/material-issue-requests', {
          params: {
            query: {
              requestTypeCode: 'REPLENISHMENT',
              ...(plantId === null ? {} : { plantId }),
              page: 1,
              size: PAGE_SIZE,
            },
          },
          signal,
        }),
      ),
  });
  if (releasedIds.length === 0) return NOTHING;
  if (result.isPending) return { ...NOTHING, state: 'pending' };
  if (result.isError) return { ...NOTHING, state: 'failed' };
  const wanted = new Set(releasedIds);
  const requests = result.data.items.filter(
    (request) =>
      request.statusCode !== 'CANCELLED' && workOrderIdsOf(request).some((id) => wanted.has(id)),
  );
  const requested = new Set(requests.flatMap(workOrderIdsOf));
  return {
    state: 'ready',
    requests,
    missingCount: shortIds.filter((id) => !requested.has(id)).length,
  };
};

const withQuery = (path: string, params: Record<string, string>): string => {
  const query = new URLSearchParams(params).toString();
  return query === '' ? path : `${path}?${query}`;
};

const plantParam = (plantId: number | null): Record<string, string> =>
  plantId === null ? {} : { plant: String(plantId) };

export const materialRequestPath = (
  plantId: number | null,
  requests: readonly MaterialIssueRequest[],
): string => {
  const [first] = requests;
  return withQuery('/production/warehouse-replenishment', {
    ...plantParam(plantId),
    ...(requests.length === 1 && first ? { id: String(first.materialIssueRequestId) } : {}),
  });
};

export const materialReadinessPath = (plantId: number | null): string =>
  withQuery('/production/material-readiness', plantParam(plantId));
