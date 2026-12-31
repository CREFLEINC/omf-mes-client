import { readEveryPage, type InOutDirection, type WarehouseInOutQuery } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';

const PAGE_SIZE = 200;
const PAGE_LIMIT = 5;

export const useInOuts = ({
  warehouseId,
  ...query
}: Omit<WarehouseInOutQuery, 'page' | 'size' | 'warehouseId'> & {
  warehouseId: number | undefined;
}) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['inout-history', warehouseId, query] as const,
    enabled: warehouseId !== undefined,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      readEveryPage(
        (page) =>
          runRequest(() =>
            client.GET('/inventory/warehouse-in-outs', {
              params: { query: { ...query, warehouseId: warehouseId ?? 0, page, size: PAGE_SIZE } },
              signal,
            }),
          ),
        PAGE_LIMIT,
      ),
  });
};

export const useInOutLots = (
  inventoryTransactionLineId: number,
  warehouseId: number,
  directionCode: InOutDirection,
) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [
      'inout-history-lots',
      inventoryTransactionLineId,
      warehouseId,
      directionCode,
    ] as const,
    queryFn: async ({ signal }) => {
      const { items } = await runRequest(() =>
        client.GET('/inventory/warehouse-in-outs/{inventoryTransactionLineId}/lots', {
          params: {
            path: { inventoryTransactionLineId },
            query: { warehouseId, directionCode },
          },
          signal,
        }),
      );

      return items;
    },
  });
};
