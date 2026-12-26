import type {
  components,
  MaterialStock,
  MaterialStockPage,
  MaterialStockQuery,
  paths,
} from '@omf-mes/api-client';
import {
  hashKey,
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  type InfiniteData,
  type UseQueryResult,
} from '@tanstack/react-query';

import { locationMarkerLabel } from '../../patterns/location-label';
import { useApiClient } from '../../patterns/api-context';
import { itemOptionLabel } from '../../patterns/item-select';
import { codeValueName } from '../../patterns/master-name';
import { runRequest } from '../../patterns/request';
import { fetchAllPages, type PagedResponse } from '../../patterns/fetch-all-pages';
import type { PcPageAt } from '../../patterns/pop-pc';
import { isInPeriod, type Period } from '../pop-work-history/period';
import { toHistoryLineView, type HistoryLineView } from '../stock-status/types';

type Client = ReturnType<typeof useApiClient>['client'];

export type Balance = components['schemas']['InventoryBalance'];
export type BalanceSummary = components['schemas']['InventoryBalanceSummary'];
export type Warehouse = components['schemas']['Warehouse'];
export type Location = components['schemas']['Location'];

export type BalanceSort = NonNullable<
  NonNullable<paths['/inventory/balances']['get']['parameters']['query']>['sort']
>;
export type BalanceSortField = Exclude<BalanceSort, `${string},${string}`>;
export type MaterialSort = NonNullable<MaterialStockQuery['sort']>;
export type MaterialSortField = MaterialSort extends `${infer Field},${string}` ? Field : never;

export const DETAIL_SIZE = 200;
const LIST_SIZE = 50;
const ALL_BUSINESS_DATES = { businessDateFrom: '2000-01-01', businessDateTo: '2999-12-31' };

export const popStockKeys = {
  all: ['pop-stock-inquiry'] as const,
  warehouses: ['pop-stock-inquiry', 'warehouses'] as const,
  uoms: ['pop-stock-inquiry', 'uoms'] as const,
  qualityNames: ['pop-stock-inquiry', 'quality-names'] as const,
  items: (query: ItemQuery, sort: BalanceSort | null) =>
    ['pop-stock-inquiry', 'items', query, sort] as const,
  locations: (query: LocationQuery) => ['pop-stock-inquiry', 'locations', query] as const,
  locationStock: (query: LocationStockQuery) =>
    ['pop-stock-inquiry', 'location-stock', query] as const,
  detail: (query: DetailQuery, sort: BalanceSort | null) =>
    ['pop-stock-inquiry', 'detail', query, sort] as const,
  lotHistory: (lotId: number, warehouseId: number) =>
    ['pop-stock-inquiry', 'lot-history', lotId, warehouseId] as const,
  lotOnHand: (lotId: number, warehouseId: number) =>
    ['pop-stock-inquiry', 'lot-on-hand', lotId, warehouseId] as const,
  materials: (query: MaterialQuery, sort: MaterialSort | null) =>
    ['pop-stock-inquiry', 'materials', query, sort] as const,
  itemOptions: (kind: ItemOptionKind, q: string, plantId: number | null) =>
    ['pop-stock-inquiry', 'item-options', kind, q, plantId] as const,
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

export interface QualityOption {
  code: string;
  name: string;
}

export const useQualityOptions = (): readonly QualityOption[] => {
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

      return data.items.map((value) => ({
        code: value.code,
        name: codeValueName('LOT_STATUS', value),
      }));
    },
  });

  return query.data ?? [];
};

export interface ItemQuery {
  warehouseId: number;
  itemId: number | null;
  q: string | null;
  qualityStatusCode: string | null;
  includeZero: boolean;
  movedIn?: Period | null;
  blockedOnly?: boolean;
}

const nextPageOf = (last: Page<unknown>, pages: readonly Page<unknown>[]): number | undefined => {
  const loaded = pages.reduce((count, each) => count + each.items.length, 0);

  return last.items.length > 0 && loaded < last.total ? pages.length + 1 : undefined;
};

const joinPages = <T>(pages: readonly Page<T>[]): Page<T> => ({
  items: pages.flatMap((each) => each.items),
  total: pages[0]?.total ?? 0,
});

const keepWhileSorting =
  (query: DetailQuery | MaterialQuery | null) =>
  <T>(
    previous: T | undefined,
    previousQuery: { queryKey: readonly unknown[] } | undefined,
  ): T | undefined =>
    query !== null && hashKey([previousQuery?.queryKey[2]]) === hashKey([query])
      ? previous
      : undefined;

const ALL_STOCK_PAGES = 100;

const fetchBlocked = async (
  fetchPage: (page: number, size: number) => Promise<PagedResponse<Balance>>,
): Promise<Balance[]> => {
  const { items, truncated } = await fetchAllPages(fetchPage, {
    size: DETAIL_SIZE,
    maxPages: ALL_STOCK_PAGES,
  });

  if (truncated) throw new Error('재고가 많아 보류 재고를 모두 불러오지 못했습니다.');

  return items.filter((row) => row.blockedQty > 0);
};

const requestItemBalances =
  (client: Client, query: ItemQuery, sort: BalanceSort | null) => (page: number, size: number) =>
    runRequest(() =>
      client.GET('/inventory/balances', {
        params: {
          query: {
            groupBy: 'ITEM',
            warehouseId: query.warehouseId,
            ...(query.itemId === null ? {} : { itemId: query.itemId }),
            ...(query.q === null ? {} : { q: query.q }),
            ...(query.qualityStatusCode === null
              ? {}
              : { qualityStatusCode: query.qualityStatusCode }),
            includeZero: query.includeZero,
            ...(sort === null ? {} : { sort }),
            page,
            size,
          },
        },
      }),
    );

export const useItemBalances = (query: ItemQuery | null, sort: BalanceSort | null = null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    initialPageParam: 1,
    getNextPageParam: nextPageOf,
    select: (data: InfiniteData<Page<Balance>, number>) => joinPages(data.pages),
    queryKey:
      query === null ? [...popStockKeys.all, 'items', 'idle'] : popStockKeys.items(query, sort),
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: async ({ pageParam }): Promise<Page<Balance>> => {
      if (query === null) throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');

      const fetchPage = requestItemBalances(client, query, sort);
      const movedIn = query.movedIn ?? null;

      if (movedIn !== null) {
        const all = await fetchAllPages(fetchPage);
        const items = all.items.filter((row) => isInPeriod(row.lastTransactionAt, movedIn));

        return { items, total: items.length };
      }

      if (query.blockedOnly === true) {
        const items = await fetchBlocked(fetchPage);

        return { items, total: items.length };
      }

      const data = await fetchPage(pageParam, LIST_SIZE);

      return { items: data.items, total: data.page.total };
    },
  });
};

export const useItemBalancePage = (
  query: ItemQuery | null,
  sort: BalanceSort | null,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();
  const movedIn = query?.movedIn ?? null;

  return useQuery({
    queryKey:
      query === null
        ? [...popStockKeys.all, 'item-page', 'idle']
        : [
            ...popStockKeys.all,
            'item-page',
            query,
            sort,
            ...(movedIn === null ? [page, size] : []),
          ],
    enabled: query !== null,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Page<Balance>> => {
      if (query === null) throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');

      const fetchPage = requestItemBalances(client, query, sort);

      if (movedIn !== null) {
        const all = await fetchAllPages(fetchPage);
        const items = all.items.filter((row) => isInPeriod(row.lastTransactionAt, movedIn));

        return { items, total: items.length };
      }

      const data = await fetchPage(page, size);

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
    getNextPageParam: nextPageOf,
    select: (data: InfiniteData<Page<Location>, number>) => joinPages(data.pages),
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

export interface LocationStockQuery {
  warehouseId: number;
  qualityStatusCode: string | null;
}

export const useLocationStock = (query: LocationStockQuery | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      query === null
        ? [...popStockKeys.all, 'location-stock', 'idle']
        : popStockKeys.locationStock(query),
    enabled: query !== null,
    queryFn: async (): Promise<Balance[]> => {
      if (query === null) throw new Error('창고를 고르기 전에는 재고를 조회하지 않습니다.');

      const { items, truncated } = await fetchAllPages(
        (page, size) =>
          runRequest(() =>
            client.GET('/inventory/balances', {
              params: {
                query: {
                  groupBy: 'LOCATION',
                  warehouseId: query.warehouseId,
                  ...(query.qualityStatusCode === null
                    ? {}
                    : { qualityStatusCode: query.qualityStatusCode }),
                  page,
                  size,
                },
              },
            }),
          ),
        { maxPages: ALL_STOCK_PAGES },
      );

      if (truncated) throw new Error('재고가 많아 위치별 재고를 모두 불러오지 못했습니다.');

      return items;
    },
  });
};

export type DetailQuery = { warehouseId: number; qualityStatusCode: string | null } & (
  { kind: 'item'; itemId: number; blockedOnly?: boolean } | { kind: 'location'; locationId: number }
);

interface DetailPage extends Page<Balance> {
  summary: BalanceSummary;
}

const requestDetailBalances =
  (client: Client, query: DetailQuery, sort: BalanceSort | null) => (page: number, size: number) =>
    runRequest(() =>
      client.GET('/inventory/balances', {
        params: {
          query: {
            groupBy: 'LOCATION',
            warehouseId: query.warehouseId,
            ...(query.kind === 'item'
              ? { itemId: query.itemId }
              : { locationId: query.locationId }),
            ...(query.qualityStatusCode === null
              ? {}
              : { qualityStatusCode: query.qualityStatusCode }),
            ...(sort !== null
              ? { sort }
              : query.kind === 'item'
                ? { sort: 'lotCreatedAt' as const }
                : {}),
            page,
            size,
          },
        },
      }),
    );

export const useDetailBalancePage = (
  query: DetailQuery | null,
  sort: BalanceSort | null,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...popStockKeys.all, 'detail-page', query, sort, page, size],
    enabled: query !== null,
    placeholderData: keepWhileSorting(query),
    queryFn: async (): Promise<DetailPage> => {
      if (query === null) throw new Error('고르기 전에는 조회하지 않습니다.');

      const data = await requestDetailBalances(client, query, sort)(page, size);

      return { items: data.items, total: data.page.total, summary: data.summary };
    },
  });
};

export const useDetailBalances = (query: DetailQuery | null, sort: BalanceSort | null = null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    initialPageParam: 1,
    getNextPageParam: nextPageOf,
    select: (data: InfiniteData<DetailPage, number>) => ({
      ...joinPages(data.pages),
      summary: data.pages[0]?.summary,
    }),
    queryKey:
      query === null ? [...popStockKeys.all, 'detail', 'idle'] : popStockKeys.detail(query, sort),
    enabled: query !== null,
    placeholderData: keepWhileSorting(query),
    queryFn: async ({ pageParam }): Promise<DetailPage> => {
      if (query === null) throw new Error('고르기 전에는 조회하지 않습니다.');

      const fetchPage = requestDetailBalances(client, query, sort);
      const data = await fetchPage(pageParam, DETAIL_SIZE);

      if (query.kind === 'item' && query.blockedOnly === true) {
        const items = await fetchBlocked((page, size) =>
          page === 1 ? Promise.resolve(data) : fetchPage(page, size),
        );
        const lotCount = new Set(items.map((row) => row.lotId)).size;

        return { items, total: items.length, summary: { ...data.summary, lotCount } };
      }

      return { items: data.items, total: data.page.total, summary: data.summary };
    },
  });
};

const requestLotHistory = async (
  client: Client,
  lotId: number,
  warehouseId: number,
  { page, size }: { page: number; size: number },
): Promise<Page<HistoryLineView>> => {
  const data = await runRequest(() =>
    client.GET('/inventory/transaction-lines', {
      params: { query: { ...ALL_BUSINESS_DATES, lotId, warehouseId, page, size } },
    }),
  );

  return { items: data.items.map(toHistoryLineView), total: data.page.total };
};

export const useLotHistory = (lotId: number, warehouseId: number) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    initialPageParam: 1,
    getNextPageParam: nextPageOf,
    select: (data: InfiniteData<Page<HistoryLineView>, number>) => joinPages(data.pages),
    queryKey: popStockKeys.lotHistory(lotId, warehouseId),
    queryFn: ({ pageParam }) =>
      requestLotHistory(client, lotId, warehouseId, { page: pageParam, size: LIST_SIZE }),
  });
};

export const useLotHistoryPage = (lotId: number, warehouseId: number, { page, size }: PcPageAt) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [...popStockKeys.lotHistory(lotId, warehouseId), 'page', page, size],
    placeholderData: keepPreviousData,
    queryFn: () => requestLotHistory(client, lotId, warehouseId, { page, size }),
  });
};

export const useLotOnHand = (lotId: number, warehouseId: number): UseQueryResult<number> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popStockKeys.lotOnHand(lotId, warehouseId),
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/inventory/balances', {
          params: { query: { groupBy: 'LOCATION', lotId, warehouseId, size: 1 } },
        }),
      );

      return data.summary.onHandQty;
    },
  });
};

export type MaterialStatus = MaterialStock['status'];

export interface MaterialQuery {
  plantId: number;
  warehouseId: number;
  finishedItemId: number;
  productionQty: number;
  q: string | null;
  status: MaterialStatus | null;
}

interface MaterialPage extends Page<MaterialStock> {
  counts: MaterialStockPage['counts'];
  producibleQty: number | null;
}

export const useMaterialStocks = (
  query: MaterialQuery | null,
  sort: MaterialSort | null,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey:
      query === null
        ? [...popStockKeys.all, 'materials', 'idle']
        : [...popStockKeys.materials(query, sort), page, size],
    enabled: query !== null,
    placeholderData: keepWhileSorting(query),
    queryFn: async (): Promise<MaterialPage> => {
      if (query === null) throw new Error('완제품을 고르기 전에는 조회하지 않습니다.');

      const { q, status, ...rest } = query;
      const data = await runRequest(() =>
        client.GET('/inventory/material-stocks', {
          params: {
            query: {
              ...rest,
              ...(q === null ? {} : { q }),
              ...(status === null ? {} : { status }),
              ...(sort === null ? {} : { sort }),
              page,
              size,
            },
          },
        }),
      );

      return {
        items: data.items,
        total: data.page.total,
        counts: data.counts,
        producibleQty: data.producibleQty,
      };
    },
  });
};

export type ItemOptionKind = 'finished' | 'any';

export interface ItemOption {
  itemId: number;
  itemCode: string;
  label: string;
}

const FINISHED_ITEM_TYPES = ['FINISHED', 'MERCHANDISE'];
const ITEM_OPTION_LIMIT = 50;

export const useItemOptions = (
  kind: ItemOptionKind,
  q: string,
  plantId: number | null,
  enabled: boolean,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popStockKeys.itemOptions(kind, q, plantId),
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<ItemOption[]> => {
      const data = await runRequest(() =>
        client.GET('/mdm/items', {
          params: {
            query: {
              ...(q === '' ? {} : { q }),
              ...(plantId === null ? {} : { plantId }),
              ...(kind === 'finished' ? { itemTypeCode: FINISHED_ITEM_TYPES } : {}),
              page: 1,
              size: ITEM_OPTION_LIMIT,
            },
          },
        }),
      );

      return data.items.map((item) => ({
        itemId: item.itemId,
        itemCode: item.itemCode,
        label: itemOptionLabel(item),
      }));
    },
  });
};

export const balancePlaceOf = (row: Balance): string | null =>
  row.locationCode == null
    ? null
    : locationMarkerLabel({
        locationCode: row.locationCode,
        locationName: row.locationName,
        aliasName: row.locationAliasName,
      });

export type ScanMatch =
  | { kind: 'lot'; lotId: number; lotNo: string; itemId: number }
  | { kind: 'location'; locationId: number; locationCode: string; name: string }
  | { kind: 'item'; itemId: number; itemCode: string }
  | { kind: 'none'; hasSimilarItem: boolean };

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
      name: locationMarkerLabel(location),
    };
  }

  const item = items.items.find((row) => same(row.itemCode, value));
  if (item !== undefined) return { kind: 'item', itemId: item.itemId, itemCode: item.itemCode };

  return { kind: 'none', hasSimilarItem: items.items.length > 0 };
};
