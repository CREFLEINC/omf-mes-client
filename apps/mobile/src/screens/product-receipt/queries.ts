import { getLot } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { findLot } from '../../patterns/lots';
import { runRequest } from '../../patterns/request';
import {
  IN_PROCESS_WAREHOUSE,
  isStocked,
  type Lot,
  type StockProbeRow,
  type StockedCheck,
  type Warehouse,
} from './receipt';

const PAGE_SIZE = 200;

export const CHOSEN_WAREHOUSE_KEY = 'product-receipt.warehouse';

export const useWarehouses = (): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['product-receipt-warehouses'] as const,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { size: PAGE_SIZE } }, signal }),
      );

      return data.items.filter((warehouse) => warehouse.isActive);
    },
  });
};

export const useProductLotByNo = (lotNo: string | null): UseQueryResult<Lot | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['product-receipt-lot-scan', lotNo] as const,
    enabled: lotNo !== null && lotNo !== '',
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      if (lotNo === null || lotNo === '') {
        throw new Error('LOT 라벨을 스캔하기 전에는 조회하지 않습니다.');
      }

      const found = await findLot(client, lotNo);

      if (found === null) {
        return null;
      }

      const detail = await runRequest(() =>
        client.GET('/trace/lots/{lotId}', {
          params: { path: { lotId: found.lotId }, query: { withProgress: true } },
          signal,
        }),
      );

      return detail.lot;
    },
  });
};

export const useLots = (
  lotIds: number[],
): { data: Map<number, Lot> | undefined; isPending: boolean; isError: boolean } => {
  const { client } = useApiClient();

  return useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: ['product-receipt-lot', lotId] as const,
      staleTime: 0,
      gcTime: 0,
      queryFn: async () => (await runRequest(() => getLot(client, lotId))).lot,
    })),
    combine: (results) => {
      const isPending = results.some((result) => result.isPending);
      const isError = results.some((result) => result.isError);
      const found = results.flatMap((result) => (result.data === undefined ? [] : [result.data]));

      return {
        data:
          lotIds.length === 0 || found.length === 0
            ? undefined
            : new Map(found.map((lot) => [lot.lotId, lot])),
        isPending: lotIds.length > 0 && isPending,
        isError,
      };
    },
  });
};

export const useLocationItemIds = (locationId: number | null): UseQueryResult<number[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['product-receipt-location-items', locationId] as const,
    enabled: locationId !== null,
    queryFn: async ({ signal }) => {
      if (locationId === null) {
        throw new Error('위치를 스캔하기 전에는 보관 품목을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/locations/{locationId}/items', {
          params: { path: { locationId } },
          signal,
        }),
      );

      return data.items.map((each) => each.itemId);
    },
  });
};

const PROBE_SIZE = 50;

const verdictOf = (
  result: { isPending: boolean; data?: StockProbeRow[] } | undefined,
  inProcess: ReadonlySet<number> | null,
  warehousesFailed: boolean,
): StockedCheck => {
  if (result === undefined || result.isPending) {
    return 'checking';
  }
  if (result.data === undefined) {
    return 'unknown';
  }
  if (inProcess === null) {
    return warehousesFailed ? 'unknown' : 'checking';
  }

  return isStocked(result.data, inProcess) ? 'stocked' : 'clear';
};

export const useStockedLots = (lotIds: number[]): Map<number, StockedCheck> => {
  const { client } = useApiClient();
  const warehouses = useWarehouses();
  const ids = [...new Set(lotIds)];
  const inProcess =
    warehouses.data === undefined
      ? null
      : new Set(
          warehouses.data
            .filter((each) => each.warehouseTypeCode === IN_PROCESS_WAREHOUSE)
            .map((each) => each.warehouseId),
        );

  return useQueries({
    queries: ids.map((lotId) => ({
      queryKey: ['product-receipt-stocked', lotId] as const,
      staleTime: 0,
      gcTime: 0,
      queryFn: async ({ signal }) => {
        const data = await runRequest(() =>
          client.GET('/inventory/balances', {
            params: { query: { lotId, size: PROBE_SIZE } },
            signal,
          }),
        );

        return data.items;
      },
    })),
    combine: (results) =>
      new Map(
        ids.map(
          (lotId, index) =>
            [lotId, verdictOf(results[index], inProcess, warehouses.isError)] as const,
        ),
      ),
  });
};
