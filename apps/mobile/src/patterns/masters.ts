import {
  type InfiniteData,
  useInfiniteQuery,
  useQueries,
  useQuery,
  type UseInfiniteQueryResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { masterName } from './master-name';
import type { ReferenceResolver } from './reference';
import { runRequest } from './request';

export const masterKeys = {
  item: (itemId: number | null) => ['master-item', itemId] as const,
  itemSearch: (term: string) => ['master-item-search', term] as const,
  uoms: () => ['master-uoms'] as const,
  suppliers: () => ['master-suppliers'] as const,
  customers: () => ['master-customers'] as const,
  defectCodes: () => ['master-defect-codes'] as const,
};

const ITEM_NAME_FRESH_MS = 10 * 60_000;

export interface ItemSummary {
  itemCode: string;
  itemName: string;
  fifoPolicyCode: string;
  storageConditionCode?: string | null;
  itemTypeCode?: string;
}

type ItemClient = ReturnType<typeof useApiClient>['client'];

export const fetchItem = async (client: ItemClient, itemId: number): Promise<ItemSummary> => {
  const data = await runRequest(() =>
    client.GET('/mdm/items/{itemId}', { params: { path: { itemId } } }),
  );

  return {
    itemCode: data.item.itemCode,
    itemName: data.item.itemName,
    fifoPolicyCode: data.item.fifoPolicyCode,
    storageConditionCode: data.item.storageConditionCode,
    itemTypeCode: data.item.itemTypeCode,
  };
};

export const useItem = (itemId: number | null): UseQueryResult<ItemSummary> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: masterKeys.item(itemId),
    enabled: itemId !== null,
    queryFn: async () => {
      if (itemId === null) {
        throw new Error('LOT을 찾기 전에는 품목을 조회하지 않습니다.');
      }

      return fetchItem(client, itemId);
    },
  });
};

export const useUomCodes = (enabled: boolean): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: masterKeys.uoms(),
    enabled,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
      );

      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });
};

export const useItemLabels = (items: readonly number[]): Map<number, ItemSummary> => {
  const { client } = useApiClient();
  const itemIds = [...new Set(items)];

  return useQueries({
    queries: itemIds.map((itemId) => ({
      queryKey: masterKeys.item(itemId),
      queryFn: () => fetchItem(client, itemId),
    })),
    combine: (results) =>
      new Map(
        results.flatMap((result, index) => {
          const itemId = itemIds[index];

          return result.data === undefined || itemId === undefined
            ? []
            : [[itemId, result.data] as const];
        }),
      ),
  });
};

export interface ItemNames {
  named: Map<number, ItemSummary>;
  pending: number;
  failed: number;
  retry: () => void;
}

export const useItemNames = (items: readonly number[]): ItemNames => {
  const { client } = useApiClient();
  const itemIds = [...new Set(items)];

  return useQueries({
    queries: itemIds.map((itemId) => ({
      queryKey: masterKeys.item(itemId),
      queryFn: () => fetchItem(client, itemId),
      staleTime: ITEM_NAME_FRESH_MS,
    })),
    combine: (results) => ({
      named: new Map(
        results.flatMap((result, index) => {
          const itemId = itemIds[index];

          return result.data === undefined || itemId === undefined
            ? []
            : [[itemId, result.data] as const];
        }),
      ),
      pending: results.filter((result) => result.isPending).length,
      failed: results.filter((result) => result.isError).length,
      retry: () => {
        for (const result of results) {
          if (result.isError) void result.refetch();
        }
      },
    }),
  });
};

export const uomLabelOf = (
  uoms: Map<number, string> | undefined,
  uomId: number | null | undefined,
): string => {
  if (uomId === null || uomId === undefined) {
    return '';
  }

  return uoms?.get(uomId) ?? '';
};

export const useItemCodes = (
  items: readonly number[],
  format: (item: ItemSummary) => string = (item) => item.itemCode,
): ReferenceResolver => {
  const { client } = useApiClient();
  const itemIds = [...new Set(items)];

  const results = useQueries({
    queries: itemIds.map((itemId) => ({
      queryKey: masterKeys.item(itemId),
      queryFn: () => fetchItem(client, itemId),
    })),
  });

  const byId = new Map(itemIds.map((itemId, index) => [itemId, results[index]] as const));

  return (id) => {
    if (id === null || id === undefined) {
      return { kind: 'empty' };
    }

    const result = byId.get(id);

    if (result === undefined) {
      return { kind: 'unknown' };
    }

    if (result.isError) {
      return { kind: 'failed' };
    }

    return result.data === undefined
      ? { kind: 'loading' }
      : { kind: 'named', label: format(result.data) };
  };
};

export interface ItemOption extends ItemSummary {
  itemId: number;
  baseUomId: number;
}

export const ITEM_SEARCH_LIMIT = 50;

interface ItemSearchPage {
  items: ItemOption[];
  page: number;
  total: number;
}

export interface ItemSearchResult {
  items: ItemOption[];
  total: number;
}

const toItemSearchResult = (data: InfiniteData<ItemSearchPage>): ItemSearchResult => ({
  items: data.pages.flatMap((each) => each.items),
  total: data.pages[0]?.total ?? 0,
});

export const useItemSearch = (term: string): UseInfiniteQueryResult<ItemSearchResult> => {
  const { client } = useApiClient();
  const q = term.trim();

  return useInfiniteQuery({
    queryKey: masterKeys.itemSearch(q),
    initialPageParam: 1,
    gcTime: 0,
    queryFn: async ({ pageParam }): Promise<ItemSearchPage> => {
      const data = await runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: { ...(q === '' ? {} : { q }), page: pageParam, size: ITEM_SEARCH_LIMIT },
          },
        }),
      );

      return {
        items: data.items.map((item) => ({
          itemId: item.itemId,
          itemCode: item.itemCode,
          itemName: item.itemName,
          fifoPolicyCode: item.fifoPolicyCode,
          storageConditionCode: item.storageConditionCode,
          baseUomId: item.baseUomId,
        })),
        page: data.page.page,
        total: data.page.total,
      };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, each) => count + each.items.length, 0);

      return last.items.length > 0 && loaded < last.total ? last.page + 1 : undefined;
    },
    select: toItemSearchResult,
  });
};

export interface SupplierSummary {
  partnerId: number;
  partnerName: string;
}

const PARTNER_PAGE_SIZE = 200;

const fetchPartners = async (
  client: ItemClient,
  roleTypeCode: 'SUPPLIER' | 'CUSTOMER',
): Promise<SupplierSummary[]> => {
  const partners: SupplierSummary[] = [];

  for (let page = 1; ; page += 1) {
    const data = await runRequest(() =>
      client.GET('/mdm/partners', {
        params: { query: { roleTypeCode, page, size: PARTNER_PAGE_SIZE } },
      }),
    );

    for (const partner of data.items) {
      partners.push({ partnerId: partner.partnerId, partnerName: partner.partnerName });
    }

    if (data.items.length < PARTNER_PAGE_SIZE || partners.length >= data.page.total) {
      return partners;
    }
  }
};

export const useSuppliers = (enabled: boolean): UseQueryResult<SupplierSummary[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: masterKeys.suppliers(),
    enabled,
    queryFn: () => fetchPartners(client, 'SUPPLIER'),
  });
};

export const useCustomerNames = (enabled: boolean): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: masterKeys.customers(),
    enabled,
    queryFn: async () => {
      const customers = await fetchPartners(client, 'CUSTOMER');

      return new Map(customers.map((partner) => [partner.partnerId, partner.partnerName]));
    },
  });
};

export interface DefectCodeLabel {
  defectCode: string;
  defectName: string;
}

export const useDefectCodes = (enabled: boolean): UseQueryResult<Map<number, DefectCodeLabel>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: masterKeys.defectCodes(),
    enabled,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/quality/defect-codes', {
          params: { query: { includeInactive: true, size: 200 } },
        }),
      );

      return new Map(
        data.items.map((code) => [
          code.defectCodeId,
          { defectCode: code.defectCode, defectName: masterName(code, code.defectName) },
        ]),
      );
    },
  });
};
