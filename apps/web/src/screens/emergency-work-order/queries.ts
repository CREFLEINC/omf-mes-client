import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { BomListResponse, RoutingListResponse, RoutingOperationListResponse } from './types';

export const emergencyWorkOrderKeys = {
  all: ['emergency-work-order'] as const,
  boms: (itemId: number | null) => ['emergency-work-order', 'boms', itemId] as const,
  routings: (itemId: number | null) => ['emergency-work-order', 'routings', itemId] as const,
  routingOperations: (routingId: number | null) =>
    ['emergency-work-order', 'routing-operations', routingId] as const,
  unreleased: () => ['emergency-work-order', 'unreleased'] as const,
};

const USABLE_ONLY = true;

export const useItemBoms = (itemId: number | null): UseQueryResult<BomListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: emergencyWorkOrderKeys.boms(itemId),
    enabled: itemId !== null,
    queryFn: ({ signal }) => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 BOM 을 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/planning/boms', {
          params: { query: { parentItemId: itemId, usableOnly: USABLE_ONLY } },
          signal,
        }),
      );
    },
  });
};

export const useItemRoutings = (itemId: number | null): UseQueryResult<RoutingListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: emergencyWorkOrderKeys.routings(itemId),
    enabled: itemId !== null,
    queryFn: ({ signal }) => {
      if (itemId === null) throw new Error('품목을 고르기 전에는 Routing 을 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/planning/routings', {
          params: { query: { itemId, usableOnly: USABLE_ONLY } },
          signal,
        }),
      );
    },
  });
};

export const useRoutingOperations = (
  routingId: number | null,
): UseQueryResult<RoutingOperationListResponse> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: emergencyWorkOrderKeys.routingOperations(routingId),
    enabled: routingId !== null,
    queryFn: ({ signal }) => {
      if (routingId === null) {
        throw new Error('Routing 개정을 고르기 전에는 공정을 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/planning/routings/{routingId}/operations', {
          params: { path: { routingId } },
          signal,
        }),
      );
    },
  });
};
