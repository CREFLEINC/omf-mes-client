import type { WorkOrderWatch } from '@omf-mes/api-client';
import { useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from './api-context';
import { runRequest } from './request';

export const WORK_ORDER_WATCH_INTERVAL_MS = 10_000;

export const popWorkOrderWatchKeys = {
  watch: (workOrderId: number) => ['pop-work-order-watch', workOrderId] as const,
};

/** 다른 단말·관리웹이 바꾼 W/O 상태와 열린 세션. 여러 곳이 함께 써도 10초에 한 번만 묻는다. */
export const usePopWorkOrderWatch = (
  workOrderId: number | null,
): UseQueryResult<WorkOrderWatch> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: popWorkOrderWatchKeys.watch(workOrderId ?? 0),
    enabled: workOrderId !== null,
    // 작업을 시작하고 옮겨 온 화면이 방금 연 세션을 바로 보게, 화면이 열릴 때마다 다시 묻는다.
    staleTime: 0,
    refetchInterval: WORK_ORDER_WATCH_INTERVAL_MS,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 상태를 확인하지 않습니다.');

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}/watch', {
          params: { path: { workOrderId } },
          signal,
        }),
      );
    },
  });
};
