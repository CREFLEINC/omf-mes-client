import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

export const workerKeys = {
  byNo: (workerNo: string | null) => ['worker-by-no', workerNo] as const,
};

export const useWorkerId = (workerNo: string | null): UseQueryResult<number | null> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: workerKeys.byNo(workerNo),
    enabled: workerNo !== null,
    queryFn: async ({ signal }) => {
      if (workerNo === null) {
        throw new Error('사번을 확인하기 전에는 작업자를 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/mdm/workers', { params: { query: { q: workerNo } }, signal }),
      );

      return data.items.find((worker) => worker.workerNo === workerNo)?.workerId ?? null;
    },
  });
};
