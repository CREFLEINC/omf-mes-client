import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import type { Location } from '../../patterns/locations';
import { runRequest } from '../../patterns/request';
import { locationIdsUnder } from './location-tree';
import { warehouseStocksOf, type WarehouseStock } from './warehouse-stocks';

type Client = ReturnType<typeof useApiClient>['client'];

export type Balance = components['schemas']['InventoryBalance'];

const PAGE_SIZE = 200;
const MAX_PAGES = 50;
const PARALLEL_PAGES = 4;

export const stockInquiryKeys = {
  items: (warehouseId: number | null) => ['stock-inquiry-items', warehouseId] as const,
  places: (warehouseId: number | null) => ['stock-inquiry-places', warehouseId] as const,
  lots: (warehouseId: number | null, itemId: number | null) =>
    ['stock-inquiry-lots', warehouseId, itemId] as const,
  elsewhere: (itemId: number) => ['stock-inquiry-elsewhere', itemId] as const,
  locations: ['stock-inquiry-location'] as const,
  location: (locationId: number) => ['stock-inquiry-location', locationId] as const,
  balances: [
    ['stock-inquiry-items'],
    ['stock-inquiry-places'],
    ['stock-inquiry-lots'],
    ['stock-inquiry-elsewhere'],
    ['stock-inquiry-location'],
  ] as const,
};

interface Page<Row> {
  items: Row[];
  page: { total: number };
}

const fetchPages = async <Row>(pageOf: (page: number) => Promise<Page<Row>>): Promise<Row[]> => {
  const first = await pageOf(1);
  const rows: Row[] = [...first.items];
  const lastPage = Math.min(MAX_PAGES, Math.ceil(first.page.total / PAGE_SIZE));

  for (let page = 2; page <= lastPage; page += PARALLEL_PAGES) {
    const count = Math.min(PARALLEL_PAGES, lastPage - page + 1);
    const loaded = await Promise.all(
      Array.from({ length: count }, (_, index) => pageOf(page + index)),
    );

    rows.push(...loaded.flatMap((each) => each.items));
  }

  return rows;
};

interface BalanceQuery {
  groupBy: 'ITEM' | 'LOCATION';
  warehouseId?: number;
  itemId?: number;
  locationId?: number;
}

const fetchAll = (client: Client, query: BalanceQuery, signal?: AbortSignal): Promise<Balance[]> =>
  fetchPages((page) =>
    runRequest(() =>
      client.GET('/inventory/balances', {
        params: { query: { ...query, page, size: PAGE_SIZE } },
        signal,
      }),
    ),
  );

const fetchLocations = (
  client: Client,
  warehouseId: number,
  signal?: AbortSignal,
): Promise<Location[]> =>
  fetchPages((page) =>
    runRequest(() =>
      client.GET('/mdm/locations', {
        params: { query: { warehouseId, includeInactive: true, page, size: PAGE_SIZE } },
        signal,
      }),
    ),
  );

export const useItemBalances = (warehouseId: number | null): UseQueryResult<Balance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockInquiryKeys.items(warehouseId),
    enabled: warehouseId !== null,
    staleTime: 0,
    queryFn: ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 알기 전에는 재고를 조회하지 않습니다.');
      }

      return fetchAll(client, { groupBy: 'ITEM', warehouseId }, signal);
    },
  });
};

export const usePlaceBalances = (warehouseId: number | null): UseQueryResult<Balance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockInquiryKeys.places(warehouseId),
    enabled: warehouseId !== null,
    staleTime: 0,
    queryFn: ({ signal }) => {
      if (warehouseId === null) {
        throw new Error('창고를 알기 전에는 재고를 조회하지 않습니다.');
      }

      return fetchAll(client, { groupBy: 'LOCATION', warehouseId }, signal);
    },
  });
};

export const useLotBalances = (
  warehouseId: number | null,
  itemId: number | null,
): UseQueryResult<Balance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockInquiryKeys.lots(warehouseId, itemId),
    enabled: warehouseId !== null && itemId !== null,
    staleTime: 0,
    queryFn: ({ signal }) => {
      if (warehouseId === null || itemId === null) {
        throw new Error('품목을 고르기 전에는 LOT 을 조회하지 않습니다.');
      }

      return fetchAll(client, { groupBy: 'LOCATION', warehouseId, itemId }, signal);
    },
  });
};

export const useOtherWarehouseStocks = (
  itemId: number,
  warehouseId: number | null,
): UseQueryResult<WarehouseStock[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockInquiryKeys.elsewhere(itemId),
    staleTime: 0,
    queryFn: ({ signal }) => fetchAll(client, { groupBy: 'LOCATION', itemId }, signal),
    select: (rows) => warehouseStocksOf(rows.filter((row) => row.warehouseId !== warehouseId)),
  });
};

export const useLocationBalances = ({
  locationId,
  warehouseId,
  isLeaf,
}: Location): UseQueryResult<Balance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockInquiryKeys.location(locationId),
    staleTime: 0,
    queryFn: async ({ signal }) => {
      if (isLeaf) return fetchAll(client, { groupBy: 'LOCATION', locationId }, signal);

      const [rows, locations] = await Promise.all([
        fetchAll(client, { groupBy: 'LOCATION', warehouseId }, signal),
        fetchLocations(client, warehouseId, signal),
      ]);
      const inside = locationIdsUnder(locationId, locations);

      return rows.filter(
        (row) =>
          row.locationId !== null && row.locationId !== undefined && inside.has(row.locationId),
      );
    },
  });
};
