import type { ApiClient, components } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

type Client = ApiClient['client'];
type Worker = components['schemas']['Worker'];

export const workerLookupKey = (workerNo: string) => ['work-start', 'worker', workerNo] as const;

export const fetchWorkersByNo = async (
  client: Client,
  workerNo: string,
  signal?: AbortSignal,
): Promise<Worker[]> => {
  const data = await runRequest(() =>
    client.GET('/mdm/workers', {
      params: { query: { workerNo: workerNo.trim(), includeInactive: true, page: 1, size: 2 } },
      signal,
    }),
  );

  return data.items;
};

export const useWorkerLookup = (workerNo: string | null): UseQueryResult<Worker[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerLookupKey(workerNo ?? ''),
    enabled: workerNo !== null,
    queryFn: ({ signal }) => {
      if (workerNo === null) throw new Error('사번 없이 조회하지 않습니다.');

      return fetchWorkersByNo(client, workerNo, signal);
    },
  });
};
