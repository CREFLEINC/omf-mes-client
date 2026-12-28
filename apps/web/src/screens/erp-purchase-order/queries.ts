import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { PurchaseOrderListQuery } from './filters';
import type { PurchaseOrderDetail, PurchaseOrderListResult } from './types';

type Client = ApiClient['client'];

export const purchaseOrderKeys = {
  all: ['erp-purchase-order'] as const,
  list: (query: PurchaseOrderListQuery) => ['erp-purchase-order', 'list', query] as const,
  detail: (purchaseOrderId: number | null) =>
    ['erp-purchase-order', 'detail', purchaseOrderId] as const,
};

const fetchList = async (
  client: Client,
  query: PurchaseOrderListQuery,
  signal?: AbortSignal,
): Promise<PurchaseOrderListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/purchase-orders', { params: { query }, signal }),
  );
  return { items: data.items, page: data.page };
};

export const usePurchaseOrderList = (
  query: PurchaseOrderListQuery,
): UseQueryResult<PurchaseOrderListResult> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purchaseOrderKeys.list(query),
    queryFn: ({ signal }) => fetchList(client, query, signal),
  });
};

export const usePurchaseOrderDetail = (
  purchaseOrderId: number | null,
): UseQueryResult<PurchaseOrderDetail> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purchaseOrderKeys.detail(purchaseOrderId),
    enabled: purchaseOrderId !== null,
    queryFn: ({ signal }) => {
      if (purchaseOrderId === null) {
        throw new Error('P/O 를 고르기 전에는 상세를 조회하지 않습니다.');
      }
      return runRequest(() =>
        client.GET('/logistics/purchase-orders/{purchaseOrderId}', {
          params: { path: { purchaseOrderId } },
          signal,
        }),
      );
    },
  });
};
