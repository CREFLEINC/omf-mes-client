import type { components } from '@omf-mes/api-client';
import { useQuery } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

type PurgeRow = components['schemas']['MaterialPurge'];

const LIST_SIZE = 200;

export const purgeListKey = (workOrderId: number) =>
  ['production-purge', 'list', workOrderId] as const;

export const usePurgeList = (workOrderId: number) => {
  const { client } = useApiClient();
  return useQuery({
    queryKey: purgeListKey(workOrderId),
    retry: false,
    queryFn: async ({ signal }): Promise<PurgeRow[]> => {
      const data = await runRequest(() =>
        client.GET('/production/purges', {
          params: { query: { workOrderId, size: LIST_SIZE } },
          signal,
        }),
      );
      return data.items;
    },
  });
};
