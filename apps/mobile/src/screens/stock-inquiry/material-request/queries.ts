import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { useApiClient } from '../../../patterns/api-context';
import { useIdempotencyKey } from '../../../patterns/idempotency';
import { createIdempotencyKey } from '../../../patterns/outbox';
import { plantToday } from '../../../patterns/plant-time';
import { runRequest, toApiError } from '../../../patterns/request';
import {
  hasManyItems,
  isOutcomeUnknown,
  stageOf,
  WATCHED_STATUSES,
  type IssueRequest,
  type IssueRequestLine,
} from './request';

const PAGE_SIZE = 50;

export const materialRequestKeys = {
  all: ['material-request'] as const,
  free: (itemId: number, warehouseIds: readonly number[]) =>
    ['material-request', 'free', itemId, warehouseIds] as const,
  open: (warehouseId: number, itemId: number) =>
    ['material-request', 'open', warehouseId, itemId] as const,
  lines: (materialIssueRequestId: number) =>
    ['material-request', 'lines', materialIssueRequestId] as const,
};

export const useFreeStock = (itemId: number, warehouseIds: number[]) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialRequestKeys.free(itemId, warehouseIds),
    enabled: warehouseIds.length > 0,
    staleTime: 0,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests/free-stock', {
          params: { query: { warehouseIds, itemIds: [itemId] } },
        }),
      );

      return data.items.filter((row) => row.itemId === itemId);
    },
  });
};

export const useOpenRequests = (warehouseId: number, itemId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: materialRequestKeys.open(warehouseId, itemId),
    staleTime: 0,
    queryFn: async () => {
      const data = await runRequest(() =>
        client.GET('/logistics/material-issue-requests', {
          params: {
            query: {
              requestTypeCode: 'REPLENISHMENT',
              destinationWarehouseId: warehouseId,
              itemId,
              replenishmentStatus: [...WATCHED_STATUSES],
              page: 1,
              size: PAGE_SIZE,
            },
          },
        }),
      );

      return data.items.filter((request) => stageOf(request) !== null);
    },
  });
};

export const useSharedRequestLines = (
  requests: readonly IssueRequest[],
): ReadonlyMap<number, IssueRequestLine[]> => {
  const { client } = useApiClient();
  const shared = requests.filter(hasManyItems).map((each) => each.materialIssueRequestId);

  return useQueries({
    queries: shared.map((materialIssueRequestId) => ({
      queryKey: materialRequestKeys.lines(materialIssueRequestId),
      staleTime: 0,
      queryFn: async () => {
        const data = await runRequest(() =>
          client.GET('/logistics/material-issue-requests/{materialIssueRequestId}', {
            params: { path: { materialIssueRequestId } },
          }),
        );

        return data.lines;
      },
    })),
    combine: (results) =>
      new Map(
        results.flatMap(({ data }, index) => {
          const id = shared[index];

          return data === undefined || id === undefined ? [] : [[id, data] as const];
        }),
      ),
  });
};

export interface RequestInput {
  qty: number;
  workerNo: string;
}

export const useRequestMaterial = (warehouseId: number, itemId: number) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const attempt = useRef<{ input: string; key: string; businessDate: string } | null>(null);

  return useMutation({
    mutationFn: ({ qty, workerNo }: RequestInput) => {
      const input = JSON.stringify([qty, workerNo]);

      if (attempt.current?.input !== input) {
        attempt.current = { input, key: createIdempotencyKey(), businessDate: plantToday() };
      }

      const { key, businessDate } = attempt.current;

      return runRequest(() =>
        client.POST('/logistics/replenishment-requests', {
          params: { header: { 'Idempotency-Key': key, 'X-Worker-No': workerNo } },
          body: {
            productionWarehouseId: warehouseId,
            businessDate,
            lines: [{ itemId, requestedQty: qty }],
          },
        }),
      );
    },
    onSuccess: () => {
      attempt.current = null;
    },
    onError: (error) => {
      if (!isOutcomeUnknown(toApiError(error))) attempt.current = null;
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: materialRequestKeys.all });
    },
  });
};

export const useCancelRequest = (target: IssueRequest | null) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const idempotencyKey = useIdempotencyKey(
    target === null
      ? null
      : `${String(target.materialIssueRequestId)}:${String(target.versionNo ?? 0)}`,
  );

  return useMutation({
    mutationFn: ({ request, workerNo }: { request: IssueRequest; workerNo: string }) => {
      const { materialIssueRequestId, versionNo } = request;

      return runRequest(() =>
        client.POST('/logistics/material-issue-requests/{materialIssueRequestId}:cancel', {
          params: {
            path: { materialIssueRequestId },
            header: { 'Idempotency-Key': idempotencyKey.current(), 'X-Worker-No': workerNo },
          },
          body: { versionNo: versionNo ?? 0 },
        }),
      );
    },
    onSuccess: () => {
      idempotencyKey.reset();
    },
    onError: (error) => {
      if (!isOutcomeUnknown(toApiError(error))) idempotencyKey.reset();
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: materialRequestKeys.all });
    },
  });
};
