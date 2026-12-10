import type { components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

type Client = ReturnType<typeof useApiClient>['client'];

export type Balance = components['schemas']['InventoryBalance'];

/** 서버 목록 한 쪽의 최대 줄 수. 넘으면 쪽을 넘겨 다 받는다. */
const PAGE_SIZE = 200;
/** 쪽 넘김 상한 — 창고 하나에 품목이 2,000 개를 넘는 일은 없다. 끝없이 돌지 않게 막는다. */
const MAX_PAGES = 10;

export const stockInquiryKeys = {
  items: (warehouseId: number | null) => ['stock-inquiry-items', warehouseId] as const,
  lots: (warehouseId: number | null, itemId: number | null) =>
    ['stock-inquiry-lots', warehouseId, itemId] as const,
};

const fetchAll = async (
  client: Client,
  query: { groupBy: 'ITEM' | 'LOCATION'; warehouseId: number; itemId?: number },
): Promise<Balance[]> => {
  const rows: Balance[] = [];

  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const data = await runRequest(() =>
      client.GET('/inventory/balances', {
        params: { query: { ...query, page, size: PAGE_SIZE } },
      }),
    );

    rows.push(...data.items);
    if (data.items.length < PAGE_SIZE || rows.length >= data.page.total) break;
  }

  return rows;
};

/**
 * 이 창고의 품목별 재고(`groupBy=ITEM`) — 현재고가 있는 품목만 온다(서버 기본 includeZero=false). 화면을 열 때마다 다시 묻는다.
 * 기기 토큰(MOBILE 단말)에 열린 조회다(서버 terminal-inventory-scope).
 */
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

/** 한 품목의 LOT · 위치별 재고(`groupBy=LOCATION`) — 같은 LOT 이 두 위치에 있으면 두 줄이다. */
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
