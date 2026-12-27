import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { SalesOrderListQuery } from './filters';
import type { SalesOrder, SalesOrderListResult } from './types';

type Client = ApiClient['client'];

export const salesOrderKeys = {
  all: ['erp-sales-order'] as const,
  list: (query: SalesOrderListQuery) => ['erp-sales-order', 'list', query] as const,
  detail: (salesOrderId: number | null) => ['erp-sales-order', 'detail', salesOrderId] as const,
};

const fetchList = async (
  client: Client,
  query: SalesOrderListQuery,
  signal?: AbortSignal,
): Promise<SalesOrderListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/sales-orders', { params: { query }, signal }),
  );
  return { items: data.items, page: data.page };
};

export const useSalesOrderList = (
  query: SalesOrderListQuery,
): UseQueryResult<SalesOrderListResult> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: salesOrderKeys.list(query),
    queryFn: ({ signal }) => fetchList(client, query, signal),
  });
};

export const useSalesOrderDetail = (salesOrderId: number | null): UseQueryResult<SalesOrder> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: salesOrderKeys.detail(salesOrderId),
    enabled: salesOrderId !== null,
    queryFn: ({ signal }) => {
      if (salesOrderId === null) {
        throw new Error('수주를 고르기 전에는 상세를 조회하지 않습니다.');
      }
      return runRequest(() =>
        client.GET('/logistics/sales-orders/{salesOrderId}', {
          params: { path: { salesOrderId } },
          signal,
        }),
      );
    },
  });
};
