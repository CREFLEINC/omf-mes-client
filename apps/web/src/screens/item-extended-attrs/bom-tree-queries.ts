import { getItem, type BatchedItem, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { BomTreeSource } from '../../patterns/bom-tree';
import { plantIdQuery } from '../../patterns/master-data-plant';
import { runRequest, toApiError } from '../../patterns/request';
import { bomKeys } from './bom-queries';
import { itemKeys } from './item-queries';

type Item = components['schemas']['Item'];

const t = messages.itemExtendedAttrs.bomTab;

export const bomTreeKeys = {
  list: (itemId: number, plantId: string) =>
    [...bomKeys.all, 'tree-list', itemId, plantId] as const,
  components: (bomId: number) => [...bomKeys.all, 'tree-components', bomId] as const,
};

export const itemBomTree = (plantId: string, signal?: AbortSignal): BomTreeSource => ({
  listKey: (itemId) => bomTreeKeys.list(itemId, plantId),
  componentsKey: bomTreeKeys.components,
  fetchList: async ({ client }, parentItemId) => {
    const data = await runRequest(() =>
      client.GET('/planning/boms', {
        params: { query: { parentItemId, ...plantIdQuery(plantId) } },
        signal,
      }),
    );
    return data.items;
  },
  fetchComponents: async ({ client }, bomId) => {
    const data = await runRequest(() =>
      client.GET('/planning/boms/{bomId}/components', { params: { path: { bomId } }, signal }),
    );
    return data.items;
  },
});

export const useBomTreeList = (parentItemId: number, plantId: string) => {
  const api = useApiClient();
  return useQuery({
    queryKey: bomTreeKeys.list(parentItemId, plantId),
    queryFn: ({ signal }) => itemBomTree(plantId, signal).fetchList(api, parentItemId),
  });
};

export interface ParentItemQuery {
  q?: string;
  itemTypeCode: readonly string[];
  page?: number;
  size?: number;
  hasBom?: true;
  plantId?: number;
}

export const PARENT_PAGE_SIZE = 100;

export const useParentItems = (query: ParentItemQuery, enabled = true) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...itemKeys.all, 'parents', query] as const,
    enabled,
    queryFn: ({ signal }) =>
      runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: {
              ...query,
              itemTypeCode: [...query.itemTypeCode],
              includeInactive: true,
              size: query.size ?? PARENT_PAGE_SIZE,
            },
          },
          signal,
        }),
      ),
  });
};

export interface ItemSummary {
  code: string | null;
  name: string;
  item: BatchedItem | null;
}

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);
  return apiError.kind === 'http' && apiError.status === 404;
};

export const useItemSummaries = (itemIds: readonly number[]): ((itemId: number) => ItemSummary) => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];
  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: itemKeys.summary(itemId),
      queryFn: () => runRequest(() => getItem(client, itemId)),
    })),
  });
  const summaries = new Map<number, ItemSummary>(
    uniqueIds.map((itemId, index) => {
      const result = results[index];
      if (result === undefined || result.isPending) {
        return [itemId, { code: null, name: t.values.loadingName, item: null }];
      }
      if (result.data !== undefined) {
        const { item } = result.data;
        return [itemId, { code: item.itemCode, name: item.itemName, item }];
      }
      const name = isNotFound(result.error) ? t.values.unknown : t.values.failedName;
      return [itemId, { code: null, name, item: null }];
    }),
  );
  return (itemId) => summaries.get(itemId) ?? { code: null, name: t.values.unknown, item: null };
};
