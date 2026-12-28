import type { ApiClient } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../api-context';
import { fetchCodeValueList } from '../code-value-list';
import { runRequest } from '../request';
import { localName } from '../master-name';

type Client = ApiClient['client'];

const ROOT = 'item-picker';

export const ITEM_PAGE_SIZE = 20;

const ITEM_TYPE_CODE_GROUP = 'ITEM_TYPE';

export const itemPickerKeys = {
  types: [ROOT, 'item-types'] as const,
  search: (
    term: string,
    itemTypeCode: string,
    page: number,
    includeInactive = false,
    hasRouting = false,
    size = ITEM_PAGE_SIZE,
    productionPlantId?: number,
  ) =>
    [
      ROOT,
      'search',
      term,
      itemTypeCode,
      page,
      includeInactive,
      hasRouting,
      size,
      productionPlantId,
    ] as const,
  availability: (itemId: number) => [ROOT, 'availability', itemId] as const,
};

export interface ItemTypeOption {
  code: string;
  codeName: string;
}

export const useItemTypeOptions = (enabled: boolean): UseQueryResult<ItemTypeOption[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: itemPickerKeys.types,
    enabled,
    queryFn: async (context) => {
      const data = await fetchCodeValueList(context, client, {
        codeGroupCode: ITEM_TYPE_CODE_GROUP,
      });

      return data.items.map((item) => ({
        code: item.code,
        codeName: localName(item.codeName, item.nameVi),
      }));
    },
  });
};

export interface ItemRow {
  itemId: number;
  itemCode: string;
  itemName: string;
  itemTypeCode: string;
  baseUomId: number;
  isActive: boolean;
}

export interface ItemSearchResult {
  rows: ItemRow[];
  total: number;
}

export const useItemSearch = (
  term: string,
  itemTypeCode: string,
  page: number,
  includeInactive = false,
  hasRouting = false,
  size: number = ITEM_PAGE_SIZE,
  productionPlantId?: number,
): UseQueryResult<ItemSearchResult> => {
  const { client } = useApiClient();
  const trimmed = term.trim();

  return useQuery({
    queryKey: itemPickerKeys.search(
      trimmed,
      itemTypeCode,
      page,
      includeInactive,
      hasRouting,
      size,
      productionPlantId,
    ),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: {
              ...(trimmed === '' ? {} : { q: trimmed }),
              ...(itemTypeCode === '' ? {} : { itemTypeCode: [itemTypeCode] }),
              ...(includeInactive ? { includeInactive: true } : {}),
              ...(hasRouting ? { hasRouting: true } : {}),
              ...(productionPlantId === undefined ? {} : { productionPlantId }),
              page,
              size,
            },
          },
          signal,
        }),
      );

      return {
        rows: data.items.map((item) => ({
          itemId: item.itemId,
          itemCode: item.itemCode,
          itemName: item.itemName,
          itemTypeCode: item.itemTypeCode,
          baseUomId: item.baseUomId,
          isActive: item.isActive,
        })),
        total: data.page.total,
      };
    },
  });
};

export type AvailabilityState =
  { kind: 'loading' } | { kind: 'failed' } | { kind: 'qty'; value: number };

const fetchAvailability = async (
  client: Client,
  itemId: number,
  signal?: AbortSignal,
): Promise<number> => {
  const data = await runRequest(() =>
    client.GET('/inventory/balances', { params: { query: { itemId, groupBy: 'ITEM' } }, signal }),
  );

  return data.items.reduce((sum, item) => sum + item.availableQty, 0);
};

export const useItemAvailability = (
  itemIds: readonly number[],
): ((itemId: number) => AvailabilityState) => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];

  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: itemPickerKeys.availability(itemId),
      queryFn: ({ signal }) => fetchAvailability(client, itemId, signal),
    })),
  });

  return (itemId) => {
    const index = uniqueIds.indexOf(itemId);
    const result = index === -1 ? undefined : results[index];

    if (result === undefined || result.isPending) return { kind: 'loading' };
    if (result.isError) return { kind: 'failed' };
    if (result.data === undefined) return { kind: 'loading' };

    return { kind: 'qty', value: result.data };
  };
};
