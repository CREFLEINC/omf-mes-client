import type { components } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { runRequest } from '../../patterns/request';
import type { GoodsIssue } from './issue-cancel';
import { issueLinesKey } from './issue-cancel-queries';
import { pickingKeys } from './queries';

const LIST_SIZE = 200;

const scanPostKeys = {
  issues: ['picking-scan-post-issues'] as const,
  ofWarehouse: (warehouseId: number | null) => ['picking-scan-post-issues', warehouseId] as const,
};

export const useScanPostIssues = (warehouseId: number | null): UseQueryResult<GoodsIssue[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: scanPostKeys.ofWarehouse(warehouseId),
    enabled: warehouseId !== null,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/logistics/goods-issues', {
            params: {
              query: { awaitingScanPostOnly: true, sort: 'issuedAt,asc', size: LIST_SIZE },
            },
            signal,
          }),
        )
      ).items,
  });
};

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
