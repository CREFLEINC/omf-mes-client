import { getItem, readEveryPage } from '@omf-mes/api-client';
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

const MASTER_PAGE_SIZE = 200;

export const masterKeys = {
  item: (itemId: number | null) => ['master-item', itemId] as const,
  itemSearch: (term: string) => ['master-item-search', term] as const,
  uoms: () => ['master-uoms'] as const,
  suppliers: () => ['master-suppliers'] as const,
  customers: () => ['master-customers'] as const,
  defectCodes: () => ['master-defect-codes'] as const,
};

export interface ItemSummary {
  itemCode: string;
  itemName: string;
  fifoPolicyCode: string;
  storageConditionCode?: string | null;
  itemTypeCode?: string;
  defaultPackage?: { uomId: number; qtyPerPackage: number } | null;
}

type ItemClient = ReturnType<typeof useApiClient>['client'];

const defaultPackageOf = (item: {
  defaultPackageUomId?: number | null;
  defaultPackageCount?: number | null;
  defaultProductionLotSize?: number | null;
}): ItemSummary['defaultPackage'] => {
  const { defaultPackageUomId: uomId, defaultPackageCount: count } = item;
  const lotSize = item.defaultProductionLotSize;

  return uomId == null || count == null || lotSize == null || count <= 0 || lotSize <= 0
    ? null
    : { uomId, qtyPerPackage: lotSize / count };
};

export const fetchItem = async (client: ItemClient, itemId: number): Promise<ItemSummary> => {
  const data = await runRequest(() => getItem(client, itemId));

  return {
    itemCode: data.item.itemCode,
    itemName: data.item.itemName,
    fifoPolicyCode: data.item.fifoPolicyCode,
    storageConditionCode: data.item.storageConditionCode,
    itemTypeCode: data.item.itemTypeCode,
    defaultPackage: defaultPackageOf(data.item),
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
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/mdm/uoms', {
            params: { query: { includeInactive: true, page, size: MASTER_PAGE_SIZE } },
            signal,
          }),
        ),
      );

      return new Map(rows.map((uom) => [uom.uomId, uom.uomCode]));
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
      notifyOnChangeProps: ['data'],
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
    queryFn: async ({ pageParam, signal }): Promise<ItemSearchPage> => {
      const data = await runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: { ...(q === '' ? {} : { q }), page: pageParam, size: ITEM_SEARCH_LIMIT },
          },
          signal,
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
  signal?: AbortSignal,
): Promise<SupplierSummary[]> => {
  const { rows } = await readEveryPage((page) =>
    runRequest(() =>
      client.GET('/mdm/partners', {
        params: { query: { roleTypeCode, page, size: PARTNER_PAGE_SIZE } },
        signal,
      }),
    ),
  );

  return rows.map((partner) => ({
    partnerId: partner.partnerId,
    partnerName: partner.partnerName,
  }));
};

export const useSuppliers = (enabled: boolean): UseQueryResult<SupplierSummary[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: masterKeys.suppliers(),
    enabled,
    queryFn: ({ signal }) => fetchPartners(client, 'SUPPLIER', signal),
  });
};

export const useCustomerNames = (enabled: boolean): UseQueryResult<Map<number, string>> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: masterKeys.customers(),
    enabled,
    queryFn: async ({ signal }) => {
      const customers = await fetchPartners(client, 'CUSTOMER', signal);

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
    queryFn: async ({ signal }) => {
      const { rows } = await readEveryPage((page) =>
        runRequest(() =>
          client.GET('/quality/defect-codes', {
            params: { query: { includeInactive: true, page, size: MASTER_PAGE_SIZE } },
            signal,
          }),
        ),
      );

      return new Map(
        rows.map((code) => [
          code.defectCodeId,
          { defectCode: code.defectCode, defectName: masterName(code, code.defectName) },
        ]),
      );
    },
  });
};
