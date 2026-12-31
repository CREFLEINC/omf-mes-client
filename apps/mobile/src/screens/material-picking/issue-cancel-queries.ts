import { readEveryPage, type ApiClient, type paths } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { dayBefore } from '../../patterns/day-stepper';
import { fetchItem, masterKeys, type ItemSummary } from '../../patterns/masters';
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
  ofWarehouse: (warehouseId: number | undefined) =>
    ['picking-cancellable-issues', warehouseId] as const,
  ofPeriod: (warehouseId: number | undefined, from: string, to: string, withItems: boolean) =>
    ['picking-cancellable-issues', warehouseId, 'period', from, to, withItems] as const,
};

const useCancellableIssuesQuery = <Selected>(
  warehouseId: number | undefined,
  select: (data: AwaitingIssues) => Selected,
): UseQueryResult<Selected> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueCancelKeys.ofWarehouse(warehouseId),
    enabled: warehouseId !== undefined,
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

export const useCancellableIssues = (
  warehouseId: number | undefined,
): UseQueryResult<GoodsIssue[]> => useCancellableIssuesQuery(warehouseId, issuesOf);

export const useCancellableCutOffCount = (warehouseId: number | undefined): number | null =>
  useCancellableIssuesQuery(warehouseId, cutOffCountOf).data ?? null;

export interface PeriodIssues extends AwaitingIssues {
  items: ReadonlyMap<number, ItemSummary>;
}

export const useIssuesOfPeriod = (
  warehouseId: number | undefined,
  from: string,
  to: string,
  withItems: boolean,
): UseQueryResult<PeriodIssues> => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return useQuery({
    queryKey: issueCancelKeys.ofPeriod(warehouseId, from, to, withItems),
    enabled: warehouseId !== undefined,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      // 서버는 기간을 UTC 날짜로 자르므로 공장 날짜 하루가 UTC 이틀에 걸친다
      const { issues, isComplete } = await readAwaitingIssues(
        client,
        {
          sourceWarehouseId: warehouseId,
          sourceDocumentTypeCode: 'PICKING_ORDER',
          issuedAtFrom: dayBefore(from, 1),
          issuedAtTo: to,
          sort: 'issuedAt,desc',
          ...(withItems ? { withLines: true } : {}),
        },
        signal,
      );
      const shown = issues.filter((issue) => {
        const date = toPlantParts(issue.issuedAt)?.date;

        return (
          issue.statusCode !== ISSUE_STATUS.registered &&
          date !== undefined &&
          from <= date &&
          date <= to
        );
      });
      const itemIds = [
        ...new Set(shown.flatMap((issue) => (issue.lines ?? []).map((line) => line.itemId))),
      ];
      const items = await Promise.all(
        itemIds.map(
          async (itemId) =>
            [
              itemId,
              await queryClient.fetchQuery({
                queryKey: masterKeys.item(itemId),
                queryFn: () => fetchItem(client, itemId),
                staleTime: Infinity,
              }),
            ] as const,
        ),
      );

      return { issues: shown, isComplete, items: new Map(items) };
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
