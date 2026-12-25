import type {
  BomWhereUsedItem,
  MaterialStock,
  MaterialStockPage,
  MaterialStockQuery,
  PurchaseOrderLineListItemForward,
} from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { locationOptionLabel } from '../../patterns/location-label';
import { runRequest } from '../../patterns/request';
import type { ReferenceSource } from './lookups';
import { sortWhereUsed, type MaterialStockScope } from './material-stock';
import { balanceKeys, fetchWholeBalances, type BalanceListQuery } from './queries';
import type { BalanceView } from './types';

const EXPORT_MAX_PAGES = 100;

export const materialStockKeys = {
  list: (query: MaterialStockQuery | null) =>
    [...balanceKeys.all, 'material-stocks', query] as const,
  item: (query: MaterialStockQuery | null, itemId: number | null) =>
    [...balanceKeys.all, 'material-stock-item', query, itemId] as const,
  whereUsed: (plantId: number, itemId: number) => ['bom-where-used', plantId, itemId] as const,
  openPurchases: (plantId: number, itemId: number) =>
    [...balanceKeys.all, 'open-purchases', plantId, itemId] as const,
};

type Client = ReturnType<typeof useApiClient>['client'];

const fetchMaterialStocks = (
  client: Client,
  query: MaterialStockQuery,
): Promise<MaterialStockPage> =>
  runRequest(() => client.GET('/inventory/material-stocks', { params: { query } }));

export const useMaterialStocks = (
  query: MaterialStockQuery | null,
): UseQueryResult<MaterialStockPage> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.list(query),
    enabled: query !== null,
    queryFn: () => fetchMaterialStocks(client, query as MaterialStockQuery),
  });
};

export const fetchAllMaterialStocks = async (
  client: Client,
  query: MaterialStockQuery,
): Promise<MaterialStock[]> => {
  const all = await fetchAllPages(
    (page, size) => fetchMaterialStocks(client, { ...query, page, size }),
    { maxPages: EXPORT_MAX_PAGES },
  );
  if (all.truncated) throw new Error('material-stocks truncated');
  return all.items;
};

export const useMaterialStockOfItem = (
  query: MaterialStockQuery | null,
  itemId: number | null,
): UseQueryResult<MaterialStock | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.item(query, itemId),
    enabled: query !== null && itemId !== null,
    queryFn: async () => {
      const all = await fetchAllPages((page, size) =>
        fetchMaterialStocks(client, { ...(query as MaterialStockQuery), page, size }),
      );
      return all.items.find((item) => item.itemId === itemId) ?? null;
    },
  });
};

export const materialBalanceQuery = (
  scope: MaterialStockScope,
  itemId: number,
): BalanceListQuery => ({
  groupBy: 'LOCATION',
  plantId: scope.plantId,
  itemId,
  ...(scope.warehouseId === null ? {} : { warehouseId: scope.warehouseId }),
});

export const useMaterialBalances = (
  scope: MaterialStockScope | null,
  itemId: number | null,
): UseQueryResult<BalanceView[]> => {
  const { client } = useApiClient();
  const query = scope === null || itemId === null ? null : materialBalanceQuery(scope, itemId);

  return useQuery({
    queryKey: [...balanceKeys.all, 'material-locations', query] as const,
    enabled: query !== null,
    queryFn: async () => (await fetchWholeBalances(client, query as BalanceListQuery)).items,
  });
};

export const useOpenPurchases = (
  plantId: number,
  itemId: number,
): UseQueryResult<PurchaseOrderLineListItemForward[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.openPurchases(plantId, itemId),
    queryFn: async () => {
      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/logistics/purchase-order-lines', {
            params: { query: { plantId, itemId, openOnly: true, page, size } },
          }),
        ),
      );
      return all.items;
    },
  });
};

export const useWhereUsed = (
  plantId: number,
  itemId: number,
): UseQueryResult<BomWhereUsedItem[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.whereUsed(plantId, itemId),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/planning/boms:where-used', {
          params: { query: { plantId, componentItemId: itemId } },
        }),
      );
      return sortWhereUsed(data.items);
    },
  });
};

export const useLocationNames = (warehouseIds: readonly number[]): ReferenceSource => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: [...new Set(warehouseIds)].map((warehouseId) => ({
      queryKey: ['stock-status-lookups', 'all-locations', warehouseId] as const,
      queryFn: () =>
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/locations', {
              params: { query: { warehouseId, includeInactive: true, page, size } },
            }),
          ),
        ),
    })),
  });

  return {
    entries: results.flatMap((result) =>
      (result.data?.items ?? []).map((item) => ({
        value: String(item.locationId),
        label: locationOptionLabel(item),
        isActive: item.isActive,
      })),
    ),
    isError: results.some((result) => result.isError),
    isLoading: results.some((result) => result.isPending),
  };
};
