import { readEveryPage, type ApiClient, type paths } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { dayBefore } from '../../patterns/day-stepper';
import { toPlantParts } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import { productionIssueKeys } from '../production-issue/queries';
import { ISSUE_STATUS, type GoodsIssue, type GoodsIssueLine } from './issue-cancel';
import { pickingKeys } from './queries';

const LIST_SIZE = 200;
const LIST_PAGE_LIMIT = 10;

type IssueListQuery = NonNullable<paths['/logistics/goods-issues']['get']['parameters']['query']>;

export interface AwaitingIssues {
  issues: GoodsIssue[];
  isComplete: boolean;
}

export const issuesOf = (awaiting: AwaitingIssues): GoodsIssue[] => awaiting.issues;

export const cutOffCountOf = (awaiting: AwaitingIssues): number | null =>
  awaiting.isComplete ? null : awaiting.issues.length;

export const readAwaitingIssues = async (
  client: ApiClient['client'],
  query: Omit<IssueListQuery, 'page' | 'size'>,
  signal: AbortSignal,
): Promise<AwaitingIssues> => {
  const { rows, complete } = await readEveryPage(
    (page) =>
      runRequest(() =>
        client.GET('/logistics/goods-issues', {
          params: { query: { ...query, page, size: LIST_SIZE } },
          signal,
        }),
      ),
    LIST_PAGE_LIMIT,
  );

  return { issues: rows, isComplete: complete };
};

export const issueLinesKey = (goodsIssueId: number) =>
  ['picking-cancellable-issue-lines', goodsIssueId] as const;

const issueCancelKeys = {
  issues: ['picking-cancellable-issues'] as const,
  ofWarehouse: (warehouseId: number) => ['picking-cancellable-issues', warehouseId] as const,
  ofDay: (warehouseId: number, date: string) =>
    ['picking-cancellable-issues', warehouseId, 'day', date] as const,
};

const useCancellableIssuesQuery = <Selected>(
  warehouseId: number,
  select: (data: AwaitingIssues) => Selected,
): UseQueryResult<Selected> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueCancelKeys.ofWarehouse(warehouseId),
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: ({ signal }) =>
      readAwaitingIssues(
        client,
        {
          sourceWarehouseId: warehouseId,
          sourceDocumentTypeCode: 'PICKING_ORDER',
          awaitingShopfloorReceiptOnly: true,
          sort: 'issuedAt,desc',
        },
        signal,
      ),
    select,
  });
};

export const useCancellableIssues = (warehouseId: number): UseQueryResult<GoodsIssue[]> =>
  useCancellableIssuesQuery(warehouseId, issuesOf);

export const useCancellableCutOffCount = (warehouseId: number): number | null =>
  useCancellableIssuesQuery(warehouseId, cutOffCountOf).data ?? null;

export const useIssuesOfDay = (
  warehouseId: number,
  date: string,
): UseQueryResult<AwaitingIssues> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueCancelKeys.ofDay(warehouseId, date),
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      // 서버는 기간을 UTC 날짜로 자르므로 공장 날짜 하루가 UTC 이틀에 걸친다
      const { issues, isComplete } = await readAwaitingIssues(
        client,
        {
          sourceWarehouseId: warehouseId,
          sourceDocumentTypeCode: 'PICKING_ORDER',
          issuedAtFrom: dayBefore(date, 1),
          issuedAtTo: date,
          sort: 'issuedAt,desc',
        },
        signal,
      );

      return {
        issues: issues.filter(
          (issue) =>
            issue.statusCode !== ISSUE_STATUS.registered &&
            toPlantParts(issue.issuedAt)?.date === date,
        ),
        isComplete,
      };
    },
  });
};

export const useIssueLines = (goodsIssueId: number): UseQueryResult<GoodsIssueLine[]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueLinesKey(goodsIssueId),
    queryFn: async ({ signal }) =>
      (
        await runRequest(() =>
          client.GET('/logistics/goods-issues/{goodsIssueId}/lines', {
            params: { path: { goodsIssueId } },
            signal,
          }),
        )
      ).items,
  });
};

export interface CancelIssueVariables {
  goodsIssueId: number;
  cancelReason: string;
  workerNo: string;
  idempotencyKey: string;
}

export const useCancelIssue = () => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ goodsIssueId, cancelReason, workerNo, idempotencyKey }: CancelIssueVariables) =>
      runRequest(() =>
        client.POST('/logistics/goods-issues/{goodsIssueId}:cancel', {
          params: {
            path: { goodsIssueId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { cancelReason },
        }),
      ),
    onSuccess: async (result) => {
      queryClient.removeQueries({ queryKey: productionIssueKeys.order(result.pickingOrderId) });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: pickingKeys.orders() }),
        queryClient.invalidateQueries({ queryKey: pickingKeys.order(result.pickingOrderId) }),
        queryClient.resetQueries({ queryKey: pickingKeys.stocks() }),
        queryClient.invalidateQueries({ queryKey: productionIssueKeys.allOrders }),
      ]);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: issueCancelKeys.issues }),
  });
};
