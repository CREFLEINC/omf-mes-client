import type {
  MaterialReadinessItem,
  MaterialReadinessWorkOrder,
  MaterialReadinessPage,
  MaterialReadinessQuery,
  MaterialReadinessRequest,
  MaterialReadinessRequestResult,
} from '@omf-mes/api-client';
import { keepPreviousData, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { replenishmentKeys } from '../production-warehouse-replenishment/queries';

export const readinessKeys = {
  all: ['material-readiness'] as const,
  orders: (query: MaterialReadinessQuery | null) =>
    ['material-readiness', 'orders', query] as const,
  items: (query: MaterialReadinessQuery | null) => ['material-readiness', 'items', query] as const,
};

export const useReadinessOrders = (
  query: MaterialReadinessQuery | null,
): UseQueryResult<MaterialReadinessPage<MaterialReadinessWorkOrder>> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: readinessKeys.orders(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/material-readiness/work-orders', {
          params: { query: query as MaterialReadinessQuery },
          signal,
        }),
      ),
  });
};

export const useReadinessItems = (
  query: MaterialReadinessQuery | null,
): UseQueryResult<MaterialReadinessPage<MaterialReadinessItem>> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: readinessKeys.items(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/logistics/material-readiness/items', {
          params: { query: query as MaterialReadinessQuery },
          signal,
        }),
      ),
  });
};

export const useRequestMaterials = (
  onSuccess: (result: MaterialReadinessRequestResult) => void,
): MasterWriteResult<MaterialReadinessRequest> => {
  const { client } = useApiClient();
  return useMasterWrite({
    request: (body, headers) =>
      client.POST('/logistics/material-readiness/requests', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [readinessKeys.all, replenishmentKeys.all],
    knownFields: [],
    onSuccess,
  });
};
