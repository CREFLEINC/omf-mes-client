import { getItem, type BatchedItem, type ApiClient, type components } from '@omf-mes/api-client';
import { messages } from '@omf-mes/i18n';
import { useQueries, useQuery, type UseQueryResult, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { BomTreeSource } from '../../patterns/bom-tree';
import { runRequest, toApiError } from '../../patterns/request';
import type { Bom, ErpBomComponent } from './types';
import { localName } from '../../patterns/master-name';
import { fetchUomList } from '../../patterns/uom-list';

const t = messages.erpBom;

export interface BomListQuery {
  parentItemId: number;
}

export const erpBomKeys = {
  all: ['erp-bom'] as const,
  list: (query: BomListQuery | null) => ['erp-bom', 'list', query] as const,
  components: (bomId: number | null) => ['erp-bom', 'components', bomId] as const,
  uoms: ['erp-bom', 'lookup', 'uoms'] as const,
  codes: (group: string) => ['erp-bom', 'lookup', 'codes', group] as const,
  parents: (query: ParentItemQuery) => ['erp-bom', 'parents', query] as const,
  item: (itemId: number) => ['erp-bom', 'lookup', 'item', itemId] as const,
};

export const fetchBomList = async ({ client }: ApiClient, query: BomListQuery): Promise<Bom[]> => {
  const data = await runRequest(() => client.GET('/planning/boms', { params: { query } }));
  return data.items;
};

export const fetchBomComponents = async (
  { client }: ApiClient,
  bomId: number,
): Promise<ErpBomComponent[]> => {
  const data = await runRequest(() =>
    client.GET('/planning/boms/{bomId}/components', { params: { path: { bomId } } }),
  );
  return data.items;
};

export const ERP_BOM_TREE: BomTreeSource = {
  listKey: (itemId) => erpBomKeys.list({ parentItemId: itemId }),
  componentsKey: (bomId) => erpBomKeys.components(bomId),
  fetchList: (api, itemId) => fetchBomList(api, { parentItemId: itemId }),
  fetchComponents: (api, bomId) => fetchBomComponents(api, bomId),
};

export const useBomList = (query: BomListQuery | null): UseQueryResult<Bom[]> => {
  const api = useApiClient();

  return useQuery({
    queryKey: erpBomKeys.list(query),
    enabled: query !== null,
    queryFn: () => {
      if (query === null) {
        throw new Error('모품목을 고르기 전에는 BOM 을 조회하지 않습니다.');
      }
      return fetchBomList(api, query);
    },
  });
};

export type NameOf = (key: string | number) => string;

const toNameOf = (entries: { value: string; label: string }[] | undefined): NameOf => {
  const names = new Map((entries ?? []).map((entry) => [entry.value, entry.label]));
  return (key) => names.get(String(key)) ?? String(key);
};

export const useUomNames = (): NameOf => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: erpBomKeys.uoms,
    queryFn: async () => {
      const data = await fetchUomList(queryClient, client);
      return data.items.map((item) => ({ value: String(item.uomId), label: item.uomCode }));
    },
  });
  return toNameOf(query.data);
};

const isNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);
  return apiError.kind === 'http' && apiError.status === 404;
};

export interface ItemSummary {
  code: string | null;
  name: string;
  item: BatchedItem | null;
}

export type ItemDetail = components['schemas']['Item'] & {
  erpSpec?: string | null;
  erpItemGroupCode?: string | null;
};

export const useItemSummaries = (itemIds: readonly number[]): ((itemId: number) => ItemSummary) => {
  const { client } = useApiClient();
  const uniqueIds = [...new Set(itemIds)];
  const results = useQueries({
    queries: uniqueIds.map((itemId) => ({
      queryKey: erpBomKeys.item(itemId),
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

export const labelOf = (summary: ItemSummary): string =>
  summary.code === null ? summary.name : `${summary.code} · ${summary.name}`;

const useCodeNames = (codeGroupCode: string): NameOf => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: erpBomKeys.codes(codeGroupCode),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode, includeInactive: true, size: 100 } },
          signal,
        }),
      );
      return data.items.map((value) => ({
        value: value.code,
        label: localName(value.codeName, value.nameVi),
      }));
    },
  });
  return toNameOf(query.data);
};

export const useItemTypeNames = (): NameOf => useCodeNames('ITEM_TYPE');

export interface ParentItemQuery {
  q?: string;
  itemTypeCode?: string;
  page?: number;
  size?: number;
  hasBom?: boolean;
}

export const PARENT_PAGE_SIZE = 100;

export const useParentItems = (query: ParentItemQuery) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: erpBomKeys.parents(query),
    queryFn: ({ signal }) => {
      const { itemTypeCode, ...rest } = query;
      const params = {
        ...rest,
        ...(itemTypeCode === undefined ? {} : { itemTypeCode: [itemTypeCode] }),
        includeInactive: true,
        size: query.size ?? PARENT_PAGE_SIZE,
      };
      return runRequest(() => client.GET('/mdm/items', { params: { query: params }, signal }));
    },
  });
};
