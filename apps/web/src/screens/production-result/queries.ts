import { useQuery, type QueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchAllPages } from '../../patterns/fetch-all-pages';
import { runRequest } from '../../patterns/request';
import type { ProcessDefectCode } from './defect-draft';
import type { Lot, WorkOrder } from './types';

export const productionResultKeys = {
  all: ['production-result'] as const,
  workOrder: (workOrderId: number) => ['production-result', 'work-order', workOrderId] as const,
  lots: (workOrderId: number) => ['production-result', 'lots', workOrderId] as const,
  defectCodes: (processId: number) => ['production-result', 'defect-codes', processId] as const,
};

export interface ProcessDefectCodes {
  items: ProcessDefectCode[];
  fallback: 'noProcess' | 'unlinked' | null;
}

export const useProcessDefectCodes = (
  processId: number | null | undefined,
): UseQueryResult<ProcessDefectCodes> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionResultKeys.defectCodes(processId ?? 0),
    enabled: processId !== undefined,
    queryFn: async ({ signal }) => {
      const all = async () =>
        (
          await fetchAllPages((page, size) =>
            runRequest(() =>
              client.GET('/quality/defect-codes', { params: { query: { page, size } }, signal }),
            ),
          )
        ).items;
      if (processId === null || processId === undefined) {
        return { items: await all(), fallback: 'noProcess' as const };
      }
      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/quality/defect-codes', {
            params: { query: { processId, page, size } },
            signal,
          }),
        ),
      );
      const hasDetail = data.items.some((code) => code.parentDefectCodeId != null && code.isActive);
      return hasDetail
        ? { items: data.items, fallback: null }
        : { items: await all(), fallback: 'unlinked' as const };
    },
  });
};

export const SAVE_FIELDS = ['goodQty', 'remarks'] as const;

export const useWorkOrder = (workOrderId: number | null): UseQueryResult<WorkOrder> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionResultKeys.workOrder(workOrderId ?? 0),
    enabled: workOrderId !== null,
    staleTime: 0,
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 상세를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/production/work-orders/{workOrderId}', {
          params: { path: { workOrderId }, query: { withProgress: true } },
          signal,
        }),
      );
    },
  });
};

export const applyResultProgress = (
  queryClient: QueryClient,
  result: { workOrderId: number; workOrderProgress?: WorkOrder['progress'] } | undefined,
): boolean => {
  const progress = result?.workOrderProgress;

  if (result === undefined || progress === undefined) return false;

  const key = productionResultKeys.workOrder(result.workOrderId);

  if (queryClient.getQueryData<WorkOrder>(key) === undefined) return false;

  queryClient.setQueryData<WorkOrder>(key, (old) =>
    old === undefined ? old : { ...old, progress },
  );

  return true;
};

export const useTargetLots = (workOrderId: number | null): UseQueryResult<Lot[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: productionResultKeys.lots(workOrderId ?? 0),
    enabled: workOrderId !== null,
    queryFn: async ({ signal }): Promise<Lot[]> => {
      if (workOrderId === null) {
        throw new Error('작업지시를 모르면 대상 LOT 을 조회하지 않습니다.');
      }

      const data = await fetchAllPages((page, size) =>
        runRequest(() =>
          client.GET('/trace/lots', { params: { query: { workOrderId, page, size } }, signal }),
        ),
      );

      return data.items;
    },
  });
};
