import type { ApiClient, paths } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type {
  ErpProductionOrder,
  ErpProductionOrderListQuery,
  ErpProductionOrderListResult,
} from './types';

type Client = ApiClient['client'];
type ContractListQuery = NonNullable<
  paths['/planning/production-orders']['get']['parameters']['query']
>;

export const erpProductionOrderKeys = {
  all: ['erp-production-order'] as const,
  list: (query: ErpProductionOrderListQuery) => ['erp-production-order', 'list', query] as const,
};

const fetchList = async (
  client: Client,
  query: ErpProductionOrderListQuery,
  signal?: AbortSignal,
): Promise<ErpProductionOrderListResult> => {
  const data = await runRequest(() =>
    client.GET('/planning/production-orders', {
      params: { query: query as ContractListQuery },
      signal,
    }),
  );
  return { items: data.items as ErpProductionOrder[], page: data.page };
};

export const useErpProductionOrderList = (
  query: ErpProductionOrderListQuery,
): UseQueryResult<ErpProductionOrderListResult> => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: erpProductionOrderKeys.list(query),
    queryFn: ({ signal }) => fetchList(client, query, signal),
  });
};
