import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { InventoryCount, InventoryCountLine, InventoryCountSummary } from './count';

const PAGE_SIZE = 200;

export const useOpenCounts = (): UseQueryResult<InventoryCount[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-open'] as const,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/inventory/counts', {
          params: { query: { inProgressOnly: true, size: PAGE_SIZE } },
        }),
      );

      return data.items;
    },
  });
};

export const useWarehouseNames = (): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-warehouses'] as const,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: PAGE_SIZE } } }),
      );

      return new Map(data.items.map((each) => [each.warehouseId, each.warehouseName]));
    },
  });
};

export const useCountLines = (
  inventoryCountId: number | null,
  locationId: number | null,
): UseQueryResult<InventoryCountLine[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-lines', inventoryCountId, locationId] as const,
    enabled: inventoryCountId !== null && locationId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      if (inventoryCountId === null || locationId === null) {
        throw new Error('실사와 위치를 고르기 전에는 라인을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/counts/{inventoryCountId}/lines', {
          params: { path: { inventoryCountId }, query: { locationId, size: PAGE_SIZE } },
        }),
      );

      return data.items;
    },
  });
};

export const useUncountedLocations = (
  inventoryCountId: number | null,
): UseQueryResult<string[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-uncounted-locations', inventoryCountId] as const,
    enabled: inventoryCountId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      if (inventoryCountId === null) {
        throw new Error('실사를 고르기 전에는 남은 위치를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/counts/{inventoryCountId}/lines', {
          params: { path: { inventoryCountId }, query: { uncountedOnly: true, size: PAGE_SIZE } },
        }),
      );

      return [
        ...new Set(
          data.items
            .map((row) => row.locationCode)
            .filter((code): code is string => code !== undefined && code !== ''),
        ),
      ].sort((left, right) => left.localeCompare(right));
    },
  });
};

export const useCountSummary = (
  inventoryCountId: number | null,
): UseQueryResult<InventoryCountSummary> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['physical-count-summary', inventoryCountId] as const,
    enabled: inventoryCountId !== null,
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      if (inventoryCountId === null) {
        throw new Error('실사를 고르기 전에는 진행을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/inventory/counts/{inventoryCountId}', {
          params: { path: { inventoryCountId } },
        }),
      );

      return data.summary;
    },
  });
};
