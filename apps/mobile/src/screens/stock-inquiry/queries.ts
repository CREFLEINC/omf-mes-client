import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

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
};

const fetchAll = async (
  client: Client,
  query: { groupBy: 'ITEM' | 'LOCATION'; warehouseId: number; itemId?: number },
): Promise<Balance[]> => {
  const pageOf = (page: number) =>
    runRequest(() =>
      client.GET('/inventory/balances', {
        params: { query: { ...query, page, size: PAGE_SIZE } },
      }),
    );
  const first = await pageOf(1);
  const rows: Balance[] = [...first.items];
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

export const useItemBalances = (warehouseId: number | null): UseQueryResult<Balance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockInquiryKeys.items(warehouseId),
    enabled: warehouseId !== null,
    staleTime: 0,
    queryFn: () => {
      if (warehouseId === null) {
        throw new Error('창고를 알기 전에는 재고를 조회하지 않습니다.');
      }

      return fetchAll(client, { groupBy: 'ITEM', warehouseId });
    },
  });
};

export const usePlaceBalances = (warehouseId: number | null): UseQueryResult<Balance[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockInquiryKeys.places(warehouseId),
    enabled: warehouseId !== null,
    staleTime: 0,
    queryFn: () => {
      if (warehouseId === null) {
        throw new Error('창고를 알기 전에는 재고를 조회하지 않습니다.');
      }

      return fetchAll(client, { groupBy: 'LOCATION', warehouseId });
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
    queryFn: () => {
      if (warehouseId === null || itemId === null) {
        throw new Error('품목을 고르기 전에는 LOT 을 조회하지 않습니다.');
      }

      return fetchAll(client, { groupBy: 'LOCATION', warehouseId, itemId });
    },
  });
};
