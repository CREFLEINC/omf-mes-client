import { getItem } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { LookupEntry, LookupSource } from '../../patterns/lookup-display';
import { runRequest, toApiError } from '../../patterns/request';
import type { PageMeta } from './types';
import { locationOptionLabel } from '../../patterns/location-label';
import { fetchUomList } from '../../patterns/uom-list';
import { fetchWarehouseList } from '../../patterns/warehouse-list';
import { fetchAllPages } from '../../patterns/fetch-all-pages';

const t = messages.materialIssueRequest;

export type { LookupEntry };

export interface LookupResult {
  entries: LookupEntry[];
  truncated: boolean;
  isError: boolean;
  isLoading: boolean;
  refetch: () => void;
}

export interface ItemLookupEntry extends LookupEntry {
  baseUomId: number;
}

export interface ItemLookupResult extends LookupResult {
  entries: ItemLookupEntry[];
}

export const EMPTY_ENTRIES: LookupEntry[] = [];

const EMPTY_ITEM_ENTRIES: ItemLookupEntry[] = [];

export const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const lookupNote = (lookup: LookupResult): string | undefined => {
  if (lookup.isError) return t.filters.lookupFailed;
  if (lookup.truncated) return t.filters.lookupTruncated;

  return undefined;
};

export const lookupKeys = {
  warehouses: ['material-issue-request-lookups', 'warehouses'] as const,
  locations: (warehouseId: number) =>
    ['material-issue-request-lookups', 'locations', warehouseId] as const,
  items: ['material-issue-request-lookups', 'items'] as const,
  itemDetail: (itemId: number) =>
    ['material-issue-request-lookups', 'item-detail', itemId] as const,
  uoms: ['material-issue-request-lookups', 'uoms'] as const,
};

export const useWarehouseOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.warehouses,
    queryFn: (context) => fetchWarehouseList(context, client, { includeInactive: true }),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.warehouseId),
        label: `${item.warehouseCode} · ${item.warehouseName}`,
        isActive: item.isActive,
        plantId: item.plantId,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useLocationOptions = (warehouseId: number | null): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.locations(warehouseId ?? 0),
    enabled: warehouseId !== null,
    queryFn: ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');
      }

      return fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { warehouseId, includeInactive: true, page, size } },
            signal,
          }),
        ),
      );
    },
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.locationId),
        label: locationOptionLabel(item),
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: warehouseId !== null && query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

export const useItemOptions = (): ItemLookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.items,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/items', { params: { query: { includeInactive: true } }, signal }),
      ),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.itemId),
        label: `${item.itemCode} · ${item.itemName}`,
        isActive: item.isActive,
        baseUomId: item.baseUomId,
      })) ?? EMPTY_ITEM_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export const useItemNameSources = (
  itemIds: readonly string[],
): ReadonlyMap<string, LookupSource> => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)].filter((itemId) => itemId !== '');

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: lookupKeys.itemDetail(Number(itemId)),
      queryFn: () => runRequest(() => getItem(client, Number(itemId))),
    })),
  });

  return new Map(
    uniqueIds.map((itemId, index): [string, LookupSource] => {
      const result = results[index];
      const item = result?.data?.item;

      return [
        itemId,
        {
          entries:
            item === undefined
              ? []
              : [
                  {
                    value: itemId,
                    label: `${item.itemCode} · ${item.itemName}`,
                    isActive: item.isActive,
                  },
                ],
          isError: result?.isError === true && !isNotFound(result.error),
          isLoading: result === undefined || result.isPending,
        },
      ];
    }),
  );
};

export const useUomOptions = (): LookupResult => {
  const { client } = useApiClient();

  const query = useQuery({
    queryKey: lookupKeys.uoms,
    queryFn: (context) => fetchUomList(context, client),
  });

  const data = query.data;

  return {
    entries:
      data?.items.map((item) => ({
        value: String(item.uomId),
        label: `${item.uomCode} · ${item.uomName}`,
        isActive: item.isActive,
      })) ?? EMPTY_ENTRIES,
    truncated: data !== undefined && isTruncated(data.page, data.items.length),
    isError: query.isError,
    isLoading: query.isPending,
    refetch: () => {
      void query.refetch();
    },
  };
};
