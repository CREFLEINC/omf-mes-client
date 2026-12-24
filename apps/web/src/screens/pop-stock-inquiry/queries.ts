import type { components } from '@omf-mes/api-client';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { codeValueName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export type Balance = components['schemas']['InventoryBalance'];
export type BalanceSummary = components['schemas']['InventoryBalanceSummary'];
export type Warehouse = components['schemas']['Warehouse'];
export type Location = components['schemas']['Location'];

export const DETAIL_SIZE = 200;
const LIST_SIZE = 50;

export const popStockKeys = {
  all: ['pop-stock-inquiry'] as const,
  warehouses: ['pop-stock-inquiry', 'warehouses'] as const,
  uoms: ['pop-stock-inquiry', 'uoms'] as const,
  qualityNames: ['pop-stock-inquiry', 'quality-names'] as const,
  items: (query: ItemQuery) => ['pop-stock-inquiry', 'items', query] as const,
  locations: (query: LocationQuery) => ['pop-stock-inquiry', 'locations', query] as const,
  detail: (query: DetailQuery) => ['pop-stock-inquiry', 'detail', query] as const,
};

export interface Page<T> {
  items: T[];
  total: number;
}

export const useWarehouses = (): UseQueryResult<Warehouse[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popStockKeys.warehouses,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/warehouses', { params: { query: { includeInactive: false } } }),
      );

      return data.items;
    },
  });
};

export const useUomCodes = (): ((uomId: number) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: popStockKeys.uoms,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/uoms', { params: { query: { includeInactive: true } } }),
      );

      return new Map(data.items.map((uom) => [uom.uomId, uom.uomCode]));
    },
  });

  return (uomId) => query.data?.get(uomId) ?? '';
};

export const useQualityNames = (): ((code: string) => string) => {
  const { client } = useApiClient();
  const query = useQuery({
    queryKey: popStockKeys.qualityNames,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode: 'LOT_STATUS', includeInactive: true, size: 100 } },
        }),
      );

      return new Map(data.items.map((value) => [value.code, codeValueName('LOT_STATUS', value)]));
    },
  });

  return (code) => query.data?.get(code) ?? code;
};

export interface ItemQuery {
  warehouseId: number;
  itemId: number | null;
  includeZero: boolean;
}

const nextPageOf = <T>(last: Page<T>, pages: readonly Page<T>[]): number | undefined => {
  const loaded = pages.reduce((count, each) => count + each.items.length, 0);

  return last.items.length > 0 && loaded < last.total ? pages.length + 1 : undefined;
};

const joinPages = <T>(pages: readonly Page<T>[]): Page<T> => ({
  items: pages.flatMap((each) => each.items),
  total: pages[0]?.total ?? 0,
});

export const useItemBalances = (query: ItemQuery | null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    initialPageParam: 1,
    getNextPageParam: nextPageOf<Balance>,
    select: (data) => joinPages(data.pages),
    queryKey: query === null ? [...popStockKeys.all, 'items', 'idle'] : popStockKeys.items(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }): Promise<Page<Balance>> => {
      if (query === null) throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: {
              groupBy: 'ITEM',
              warehouseId: query.warehouseId,
              ...(query.itemId === null ? {} : { itemId: query.itemId }),
              includeZero: query.includeZero,
              page: pageParam,
              size: LIST_SIZE,
            },
          },
        }),
      );

      return { items: data.items, total: data.page.total };
    },
  });
};

export interface LocationQuery {
  warehouseId: number;
  locationCode: string | null;
}

export const useLocations = (query: LocationQuery | null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    initialPageParam: 1,
    getNextPageParam: nextPageOf<Location>,
    select: (data) => joinPages(data.pages),
    queryKey:
      query === null ? [...popStockKeys.all, 'locations', 'idle'] : popStockKeys.locations(query),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }): Promise<Page<Location>> => {
      if (query === null) throw new Error('창고를 고르기 전에는 위치를 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/mdm/locations', {
          params: {
            query: {
              warehouseId: query.warehouseId,
              includeInactive: false,
              ...(query.locationCode === null ? {} : { locationCode: query.locationCode }),
              page: pageParam,
              size: LIST_SIZE,
            },
          },
        }),
      );

      return { items: data.items, total: data.page?.total ?? data.items.length };
    },
  });
};

export type DetailQuery =
  | { kind: 'item'; warehouseId: number; itemId: number }
  | { kind: 'location'; warehouseId: number; locationId: number };

export const useDetailBalances = (
  query: DetailQuery | null,
): UseQueryResult<Page<Balance> & { summary: BalanceSummary }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: query === null ? [...popStockKeys.all, 'detail', 'idle'] : popStockKeys.detail(query),
    enabled: query !== null,
    queryFn: async () => {
      if (query === null) throw new Error('고르기 전에는 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: {
            query: {
              groupBy: 'LOCATION',
              warehouseId: query.warehouseId,
              ...(query.kind === 'item'
                ? { itemId: query.itemId }
                : { locationId: query.locationId }),
              page: 1,
              size: DETAIL_SIZE,
            },
          },
        }),
      );

      return { items: data.items, total: data.page.total, summary: data.summary };
    },
  });
};

export type ScanMatch =
  | { kind: 'lot'; lotId: number; lotNo: string; itemId: number }
  | { kind: 'location'; locationId: number; locationCode: string }
  | { kind: 'item'; itemId: number; itemCode: string }
  | { kind: 'none' };

const same = (left: string, right: string): boolean =>
  left.trim().toUpperCase() === right.trim().toUpperCase();

export const resolveScan = async (
  client: Client,
  value: string,
  warehouseId: number | null,
): Promise<ScanMatch> => {
  const [lots, locations, items] = await Promise.all([
    runRequest(() =>
      client.GET('/trace/lots', { params: { query: { lotNo: value, page: 1, size: 2 } } }),
    ),
    warehouseId === null
      ? Promise.resolve({ items: [] as Location[] })
      : runRequest(() =>
          client.GET('/mdm/locations', {
            params: { query: { warehouseId, locationCode: value } },
          }),
        ),
    runRequest(() => client.GET('/mdm/items', { params: { query: { q: value, size: 20 } } })),
  ]);

  const lot = lots.items.find((row) => same(row.lotNo, value));
  if (lot !== undefined) {
    return { kind: 'lot', lotId: lot.lotId, lotNo: lot.lotNo, itemId: lot.itemId };
  }

  const location = locations.items.find((row) => same(row.locationCode, value));
  if (location !== undefined) {
    return {
      kind: 'location',
      locationId: location.locationId,
      locationCode: location.locationCode,
    };
  }

  const item = items.items.find((row) => same(row.itemCode, value));
  if (item !== undefined) return { kind: 'item', itemId: item.itemId, itemCode: item.itemCode };

  return { kind: 'none' };
};
