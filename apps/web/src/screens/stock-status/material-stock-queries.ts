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
import { runRequest } from '../../patterns/request';
import { locationLabelWithRole } from '../../patterns/system-location';
import type { ReferenceSource } from './lookups';
import {
  sortWhereUsed,
  toIssueRequestShares,
  type IssueRequestShare,
  type MaterialStockScope,
} from './material-stock';
import { balanceKeys, fetchWholeBalances, type BalanceListQuery } from './queries';
import type { BalanceView } from './types';

const EXPORT_MAX_PAGES = 100;

export const materialStockKeys = {
  list: (query: MaterialStockQuery | null) =>
    [...balanceKeys.all, 'material-stocks', query] as const,
  whereUsed: (plantId: number, itemId: number) => ['bom-where-used', plantId, itemId] as const,
  openPurchases: (plantId: number, itemId: number) =>
    [...balanceKeys.all, 'open-purchases', plantId, itemId] as const,
  issueRequests: (scope: MaterialStockScope, itemId: number) =>
    [...balanceKeys.all, 'issue-requests', scope.plantId, scope.warehouseId, itemId] as const,
};

type Client = ReturnType<typeof useApiClient>['client'];

const fetchMaterialStocks = (
  client: Client,
  query: MaterialStockQuery,
  signal?: AbortSignal,
): Promise<MaterialStockPage> =>
  runRequest(() => client.GET('/inventory/material-stocks', { params: { query }, signal }));

export const useMaterialStocks = (
  query: MaterialStockQuery | null,
): UseQueryResult<MaterialStockPage> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.list(query),
    enabled: query !== null,
    queryFn: ({ signal }) => fetchMaterialStocks(client, query as MaterialStockQuery, signal),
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
    queryFn: async ({ signal }) =>
      (await fetchWholeBalances(client, query as BalanceListQuery, { signal })).items,
  });
};

export const useOpenPurchases = (
  plantId: number,
  itemId: number,
  enabled = true,
): UseQueryResult<PurchaseOrderLineListItemForward[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.openPurchases(plantId, itemId),
    enabled,
    queryFn: async ({ signal }) => {
      const all = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/logistics/purchase-order-lines', {
            params: { query: { plantId, itemId, openOnly: true, page, size } },
            signal,
          }),
        ),
      );
      return all.items;
    },
  });
};

export const useIssueRequestShares = (
  scope: MaterialStockScope,
  itemId: number,
  enabled: boolean,
): UseQueryResult<IssueRequestShare[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.issueRequests(scope, itemId),
    enabled,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests/planned-stock', {
          params: {
            query: {
              plantId: scope.plantId,
              itemId,
              ...(scope.warehouseId === null
                ? { requestTypeCode: 'WORK_ORDER' as const }
                : { sourceWarehouseId: scope.warehouseId }),
            },
          },
          signal,
        }),
      );
      return toIssueRequestShares(data.items);
    },
  });
};

export const useWhereUsed = (
  plantId: number,
  itemId: number,
  enabled = true,
): UseQueryResult<BomWhereUsedItem[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialStockKeys.whereUsed(plantId, itemId),
    enabled,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/planning/boms:where-used', {
          params: { query: { plantId, componentItemId: itemId } },
          signal,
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
      queryFn: ({ signal }) =>
        fetchAllPages((page, size) =>
          runRequest(() =>
            client.GET('/mdm/locations', {
              params: { query: { warehouseId, includeInactive: true, page, size } },
              signal,
            }),
          ),
        ),
    })),
  });

  return {
    entries: results.flatMap((result) =>
      (result.data?.items ?? []).map((item) => ({
        value: String(item.locationId),
        label: locationLabelWithRole(item),
        isActive: item.isActive,
      })),
    ),
    isError: results.some((result) => result.isError),
    isLoading: results.some((result) => result.isPending),
  };
};
