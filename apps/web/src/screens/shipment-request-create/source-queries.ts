import type { ApiClient } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { SourceFilterQuery } from './filters';
import {
  toSalesOrderDetailView,
  toSalesOrderView,
  type SalesOrderDetailView,
  type SalesOrderListResult,
} from './types';

type Client = ApiClient['client'];

export const sourceQueryKeys = {
  listAll: ['shipment-request-create', 'sales-orders', 'list'] as const,
  list: (query: SourceFilterQuery & { page?: number }) =>
    [...sourceQueryKeys.listAll, query] as const,
  detail: (salesOrderId: number | null) =>
    ['shipment-request-create', 'sales-orders', 'detail', salesOrderId] as const,
};

export type SalesOrderListQuery = SourceFilterQuery & { page?: number; size?: number };

const fetchSalesOrderList = async (
  client: Client,
  query: SalesOrderListQuery,
  signal?: AbortSignal,
): Promise<SalesOrderListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/sales-orders', { params: { query }, signal }),
  );

  return { items: data.items.map(toSalesOrderView), page: data.page };
};

export const useSalesOrderList = (
  query: SalesOrderListQuery,
): UseQueryResult<SalesOrderListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: sourceQueryKeys.list(query),
    queryFn: ({ signal }) => fetchSalesOrderList(client, query, signal),
  });
};

const fetchSalesOrderDetail = async (
  client: Client,
  salesOrderId: number,
  signal?: AbortSignal,
): Promise<SalesOrderDetailView> => {
  const data = await runRequest(() =>
    client.GET('/logistics/sales-orders/{salesOrderId}', {
      params: { path: { salesOrderId } },
      signal,
    }),
  );

  return toSalesOrderDetailView(data);
};

export const useSalesOrderDetail = (
  salesOrderId: number | null,
): UseQueryResult<SalesOrderDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: sourceQueryKeys.detail(salesOrderId),
    enabled: salesOrderId !== null,
    queryFn: ({ signal }) => {
      if (salesOrderId === null) {
        throw new Error('지시서를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return fetchSalesOrderDetail(client, salesOrderId, signal);
    },
  });
};
