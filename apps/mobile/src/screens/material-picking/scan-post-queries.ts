import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { GoodsIssue } from './issue-cancel';
import {
  cutOffCountOf,
  issueLinesKey,
  issuesOf,
  readAwaitingIssues,
  type AwaitingIssues,
} from './issue-cancel-queries';
import { pickingKeys } from './queries';

const scanPostKeys = {
  issues: ['picking-scan-post-issues'] as const,
  ofWarehouse: (warehouseId: number | null) => ['picking-scan-post-issues', warehouseId] as const,
};

const useScanPostIssuesQuery = <Selected>(
  warehouseId: number | null,
  select: (data: AwaitingIssues) => Selected,
): UseQueryResult<Selected> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: scanPostKeys.ofWarehouse(warehouseId),
    enabled: warehouseId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      readAwaitingIssues(client, { awaitingScanPostOnly: true, sort: 'issuedAt,asc' }, signal),
    select,
  });
};

export const useScanPostIssues = (warehouseId: number | null): UseQueryResult<GoodsIssue[]> =>
  useScanPostIssuesQuery(warehouseId, issuesOf);

export const useScanPostCutOffCount = (warehouseId: number | null): number | null =>
  useScanPostIssuesQuery(warehouseId, cutOffCountOf).data ?? null;

export interface ScanPostVariables {
  goodsIssueId: number;
  body: components['schemas']['GoodsIssueScanPost'];
  workerNo: string;
  idempotencyKey: string;
}

export const useScanPost = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ goodsIssueId, body, workerNo, idempotencyKey }: ScanPostVariables) =>
      runRequest(() =>
        client.POST('/logistics/goods-issues/{goodsIssueId}:scan-post', {
          params: {
            path: { goodsIssueId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body,
        }),
      ),
    onSuccess: () => queryClient.resetQueries({ queryKey: pickingKeys.stocks() }),
    onSettled: (_data, _error, { goodsIssueId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: scanPostKeys.issues }),
        queryClient.invalidateQueries({ queryKey: issueLinesKey(goodsIssueId) }),
      ]),
  });
};
