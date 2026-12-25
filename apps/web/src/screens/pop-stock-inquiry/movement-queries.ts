import type {
  WarehouseMovementDocumentPage,
  WarehouseMovementDocumentQuery,
  WarehouseMovementPage,
  WarehouseMovementQuery,
} from '@omf-mes/api-client';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import { movementKeys } from '../warehouse-movement/queries';

const LIST_SIZE = 50;

interface ServerPage<T> {
  items: T[];
  page: { total: number };
}

const nextPageOf = (last: ServerPage<unknown>, pages: readonly ServerPage<unknown>[]) => {
  const loaded = pages.reduce((count, each) => count + each.items.length, 0);

  return last.items.length > 0 && loaded < last.page.total ? pages.length + 1 : undefined;
};

const joined = <T>(pages: readonly ServerPage<T>[]) => ({
  items: pages.flatMap((each) => each.items),
  total: pages[0]?.page.total ?? 0,
});

type Unpaged<Query> = Omit<Query, 'page' | 'size'>;

export const useMovementItems = (query: Unpaged<WarehouseMovementQuery> | null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: [...movementKeys.all, 'pop-items', query] as const,
    enabled: query !== null,
    initialPageParam: 1,
    getNextPageParam: nextPageOf,
    select: ({ pages }: InfiniteData<WarehouseMovementPage, number>) => ({
      ...joined(pages),
      counts: pages[0]?.resultCounts,
    }),
    queryFn: async ({ pageParam }) => {
      if (query === null) throw new Error('창고를 고르기 전에는 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/logistics/warehouse-movements', {
          params: { query: { ...query, page: pageParam, size: LIST_SIZE } },
        }),
      );
    },
  });
};

export const useMovementDocumentRows = (query: Unpaged<WarehouseMovementDocumentQuery> | null) => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: [...movementKeys.all, 'pop-documents', query] as const,
    enabled: query !== null,
    initialPageParam: 1,
    getNextPageParam: nextPageOf,
    select: ({ pages }: InfiniteData<WarehouseMovementDocumentPage, number>) => ({
      ...joined(pages),
      counts: pages[0]?.statusCounts,
    }),
    queryFn: async ({ pageParam }) => {
      if (query === null) throw new Error('창고를 고르기 전에는 조회하지 않습니다.');

      return runRequest(() =>
        client.GET('/logistics/warehouse-movement-documents', {
          params: { query: { ...query, page: pageParam, size: LIST_SIZE } },
        }),
      );
    },
  });
};
