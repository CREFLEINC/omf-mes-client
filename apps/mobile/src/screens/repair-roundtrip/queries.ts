import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import type { UseMutationResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import {
  defectWindow,
  toDispatchBody,
  toReturnBody,
  type DefectRecord,
  type RepairExecution,
  type RepairResult,
} from './repair';

export const repairKeys = {
  defects: (lotId: number | null) => ['repair-defects', lotId] as const,
  open: () => ['repair-open', 'all'] as const,
  openForLot: (lotId: number | null) => ['repair-open', 'lot', lotId ?? 'none'] as const,
};

export const useDefectRecords = (lotId: number | null): UseQueryResult<DefectRecord[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: repairKeys.defects(lotId),
    enabled: lotId !== null,
    queryFn: async ({ signal }) => {
      if (lotId === null) {
        throw new Error('LOT을 찾기 전에는 불량을 조회하지 않습니다.');
      }

      const window = defectWindow(new Date());
      const data = await runRequest(() =>
        client.GET('/quality/defect-records', {
          params: {
            query: { lotId, detectedFrom: window.from, detectedTo: window.to },
          },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export const useOpenRepairs = (): UseQueryResult<RepairExecution[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: repairKeys.open(),
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/repair-executions', { params: { query: { open: true } }, signal }),
      );

      return data.items;
    },
  });
};

export const useOpenRepairsForLot = (lotId: number | null): UseQueryResult<RepairExecution[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: repairKeys.openForLot(lotId),
    enabled: lotId !== null,
    queryFn: async ({ signal }) => {
      if (lotId === null) {
        throw new Error('LOT 을 스캔하기 전에는 열린 건을 조회하지 않습니다.');
      }

      const data = await runRequest(() =>
        client.GET('/production/repair-executions', {
          params: { query: { open: true, lotId } },
          signal,
        }),
      );

      return data.items;
    },
  });
};

export interface DispatchVariables {
  defect: DefectRecord;
  qty: string;
  workerNo: string;
  idempotencyKey: string;
}

export interface ReturnVariables {
  repairExecutionId: number;
  result: RepairResult;
  workerNo: string;
  idempotencyKey: string;
}

export const useDispatchRepair = (): UseMutationResult<
  RepairExecution,
  Error,
  DispatchVariables
> => {
  const { client } = useApiClient();
  const queries = useQueryClient();

  return useMutation({
    mutationFn: ({ defect, qty, workerNo, idempotencyKey }: DispatchVariables) =>
      runRequest(() =>
        client.POST('/production/repair-executions', {
          params: {
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: toDispatchBody(defect, qty, new Date().toISOString()),
        }),
      ),
    onSuccess: () => {
      void queries.invalidateQueries({ queryKey: ['repair-open'] });
    },
  });
};

export const useReturnRepair = (): UseMutationResult<RepairExecution, Error, ReturnVariables> => {
  const { client } = useApiClient();
  const queries = useQueryClient();

  return useMutation({
    mutationFn: ({ repairExecutionId, result, workerNo, idempotencyKey }: ReturnVariables) =>
      runRequest(() =>
        client.POST('/production/repair-executions/{repairExecutionId}:return', {
          params: {
            path: { repairExecutionId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: toReturnBody(new Date().toISOString(), result),
        }),
      ),
    onSuccess: () => {
      void queries.invalidateQueries({ queryKey: ['repair-open'] });
    },
  });
};
