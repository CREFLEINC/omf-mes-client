import type { components } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest } from '../../patterns/request';
import { productionFlowKeys } from './flow-queries';
import { applyResultProgress, productionResultKeys } from './queries';
import type {
  ProductionResult,
  ProductionResultCancel,
  ProductionResultCorrect,
} from './result-correction-model';

type CodeValue = components['schemas']['CodeValue'];

export const RESULT_PAGE_SIZE = 200;

export interface WorkOrderResults {
  items: ProductionResult[];
  truncated: boolean;
}

export const resultCorrectionKeys = {
  all: ['production-result-correction'] as const,
  results: (workOrderId: number) =>
    ['production-result-correction', 'results', workOrderId] as const,
  reasons: ['production-result-correction', 'reasons'] as const,
  hasRows: (workOrderId: number) =>
    ['production-result-correction', 'has-rows', workOrderId] as const,
};

export const useHasResultRows = (
  workOrderId: number | null,
  enabled: boolean,
): UseQueryResult<boolean> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultCorrectionKeys.hasRows(workOrderId ?? 0),
    enabled: enabled && workOrderId !== null,
    queryFn: async ({ signal }) => {
      if (workOrderId === null) throw new Error('작업지시가 없으면 실적을 세지 않습니다.');
      const data = await runRequest(() =>
        client.GET('/production/production-results', {
          params: { query: { workOrderId, page: 1, size: 1 } },
          signal,
        }),
      );

      return data.page.total > 0;
    },
  });
};

export const useWorkOrderResults = (
  workOrderId: number,
  enabled: boolean,
): UseQueryResult<WorkOrderResults> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultCorrectionKeys.results(workOrderId),
    enabled,
    staleTime: 0,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/production/production-results', {
          params: {
            query: { workOrderId, latestOnly: true, page: 1, size: RESULT_PAGE_SIZE },
          },
          signal,
        }),
      );

      return { items: data.items, truncated: data.page.total > data.items.length };
    },
  });
};

type FreshLot = components['schemas']['LotDetailResponse']['lot'];

export interface FreshLotDetails {
  byId: Map<number, FreshLot>;
  checking: boolean;
  failed: boolean;
  retry: () => void;
}

export const useFreshLotDetails = (lotIds: readonly number[], since: number): FreshLotDetails => {
  const { client } = useApiClient();
  const results = useQueries({
    queries: lotIds.map((lotId) => ({
      queryKey: productionFlowKeys.lotDetail(lotId),
      queryFn: ({ signal }) =>
        runRequest(() =>
          client.GET('/trace/lots/{lotId}', {
            params: { path: { lotId }, query: { withProgress: true } },
            signal,
          }),
        ),
    })),
  });
  const byId = new Map<number, FreshLot>();
  let checking = false;
  let failed = false;
  const idle: (() => void)[] = [];
  for (const [index, result] of results.entries()) {
    const lotId = lotIds[index];
    const isFresh =
      result.data !== undefined &&
      result.dataUpdatedAt >= since &&
      !result.isFetching &&
      !result.isError;
    if (lotId !== undefined && isFresh && result.data !== undefined) {
      byId.set(lotId, result.data.lot);
    } else if (result.isError && !result.isFetching) {
      failed = true;
    } else {
      checking = true;
      if (!result.isFetching) idle.push(() => void result.refetch());
    }
  }
  const idleCount = idle.length;
  useEffect(() => {
    for (const refetch of idle) refetch();
  }, [idleCount]);

  return {
    byId,
    checking,
    failed,
    retry: () => {
      for (const result of results) {
        if (!result.isFetching) void result.refetch();
      }
    },
  };
};

export const useCorrectReasons = (enabled: boolean): UseQueryResult<CodeValue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: resultCorrectionKeys.reasons,
    enabled,
    queryFn: async ({ signal }) => {
      const data = await runRequest(() =>
        client.GET('/mdm/code-values', {
          params: {
            query: { codeGroupCode: 'PRODUCTION_RESULT_CORRECT_REASON', page: 1, size: 100 },
          },
          signal,
        }),
      );

      return data.items
        .filter((item) => item.isActive)
        .sort((left, right) => left.displayOrder - right.displayOrder);
    },
  });
};

const CORRECT_FIELDS = ['reasonCode', 'note', 'goodQty', 'defectQty'] as const;

export const useResultCorrect = ({
  productionResultId,
  workerNo,
  onSuccess,
}: {
  productionResultId: number;
  workerNo: string;
  onSuccess: (result: ProductionResult) => void;
}): MasterWriteResult<ProductionResultCorrect> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMasterWrite<ProductionResultCorrect, ProductionResult>({
    request: (body, headers) =>
      client.POST('/production/production-results/{productionResultId}:correct', {
        params: {
          path: { productionResultId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [resultCorrectionKeys.all, productionFlowKeys.all, productionResultKeys.all],
    knownFields: CORRECT_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (result) => {
      applyResultProgress(queryClient, result);
      onSuccess(result);
    },
  });
};

const CANCEL_FIELDS = ['reasonCode', 'note'] as const;

export const useResultCancel = ({
  productionResultId,
  workerNo,
  onSuccess,
}: {
  productionResultId: number;
  workerNo: string;
  onSuccess: (result: ProductionResult) => void;
}): MasterWriteResult<ProductionResultCancel> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMasterWrite<ProductionResultCancel, ProductionResult>({
    request: (body, headers) =>
      client.POST('/production/production-results/{productionResultId}:cancel', {
        params: {
          path: { productionResultId },
          header: { 'Idempotency-Key': headers['Idempotency-Key'], 'X-Worker-No': workerNo },
        },
        body,
      }),
    etagPath: null,
    invalidateKeys: [resultCorrectionKeys.all, productionFlowKeys.all, productionResultKeys.all],
    knownFields: CANCEL_FIELDS,
    keyLifetime: 'until-applied',
    onSuccess: (result) => {
      applyResultProgress(queryClient, result);
      onSuccess(result);
    },
  });
};
