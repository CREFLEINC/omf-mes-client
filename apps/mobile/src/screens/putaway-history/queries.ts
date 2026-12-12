import type { components } from '@omf-mes/api-client';
import {
  useInfiniteQuery,
  useQueries,
  type InfiniteData,
  type UseInfiniteQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { locationKeys, type Location } from '../../patterns/locations';
import { runRequest } from '../../patterns/request';

export type PutawayRecord = components['schemas']['PutawayRecord'];

export type PutawayRecordScope = 'WORKER' | 'TERMINAL';

const PAGE_SIZE = 50;

export const putawayRecordKeys = {
  all: ['putaway-records'] as const,
  list: (scope: PutawayRecordScope, workerNo: string | null, businessDate: string) =>
    ['putaway-records', scope, scope === 'WORKER' ? workerNo : null, businessDate] as const,
};

interface PutawayRecordPage {
  items: PutawayRecord[];
  page: number;
  total: number;
}

export interface PutawayRecordList {
  items: PutawayRecord[];
  total: number;
}

const toList = (data: InfiniteData<PutawayRecordPage>): PutawayRecordList => ({
  items: data.pages.flatMap((each) => each.items),
  total: data.pages[0]?.total ?? 0,
});

export const usePutawayRecords = (
  scope: PutawayRecordScope,
  workerNo: string | null,
  businessDate: string,
): UseInfiniteQueryResult<PutawayRecordList> => {
  const { client } = useApiClient();

  return useInfiniteQuery({
    queryKey: putawayRecordKeys.list(scope, workerNo, businessDate),
    enabled: scope === 'TERMINAL' || workerNo !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<PutawayRecordPage> => {
      if (scope === 'WORKER' && workerNo === null) {
        throw new Error('사번을 확인하기 전에는 내 기록을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/logistics/putaway-records', {
          params: {
            query: { scope, businessDate, page: pageParam, size: PAGE_SIZE },
            ...(scope === 'WORKER' && workerNo !== null
              ? { header: { 'X-Worker-No': workerNo } }
              : {}),
          },
        }),
      );

      return { items: data.items, page: data.page.page, total: data.page.total };
    },
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((count, each) => count + each.items.length, 0);

      return last.items.length > 0 && loaded < last.total ? last.page + 1 : undefined;
    },
    select: toList,
  });
};

export const useLocationMasters = (locationIds: readonly number[]): Map<number, Location> => {
  const { client } = useApiClient();
  const unique = [...new Set(locationIds)];
  const results = useQueries({
    queries: unique.map((locationId) => ({
      queryKey: locationKeys.byId(locationId),
      staleTime: 10 * 60_000,
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/mdm/locations/{locationId}', { params: { path: { locationId } } }),
        );

        return data.location;
      },
    })),
  });

  const found = new Map<number, Location>();
  results.forEach((result, index) => {
    const id = unique[index];
    if (id !== undefined && result.data !== undefined) found.set(id, result.data);
  });

  return found;
};
