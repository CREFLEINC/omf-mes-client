import type { WarehouseMovementDocumentQuery, WarehouseMovementQuery } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { keepWhilePaging, type PcPageAt } from '../../patterns/pop-pc';
import { runRequest } from '../../patterns/request';
import { movementKeys } from '../warehouse-movement/queries';

type Unpaged<Query> = Omit<Query, 'page' | 'size'>;

export const useMovementItems = (
  query: Unpaged<WarehouseMovementQuery> | null,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();
  const listKey = [...movementKeys.all, 'pop-items', query] as const;

  return useQuery({
    queryKey: [...listKey, page, size],
    enabled: query !== null,
    placeholderData: keepWhilePaging(listKey),
    queryFn: async ({ signal }) => {
      if (query === null) throw new Error('창고를 고르기 전에는 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/logistics/warehouse-movements', {
          params: { query: { ...query, page, size } },
          signal,
        }),
      );

      return { items: data.items, total: data.page.total, counts: data.resultCounts };
    },
  });
};

export const useMovementDocumentRows = (
  query: Unpaged<WarehouseMovementDocumentQuery> | null,
  { page, size }: PcPageAt,
) => {
  const { client } = useApiClient();
  const listKey = [...movementKeys.all, 'pop-documents', query] as const;

  return useQuery({
    queryKey: [...listKey, page, size],
    enabled: query !== null,
    placeholderData: keepWhilePaging(listKey),
    queryFn: async ({ signal }) => {
      if (query === null) throw new Error('창고를 고르기 전에는 조회하지 않습니다.');

      const data = await runRequest(() =>
        client.GET('/logistics/warehouse-movement-documents', {
          params: { query: { ...query, page, size } },
          signal,
        }),
      );

      return { items: data.items, total: data.page.total, counts: data.statusCounts };
    },
  });
};
