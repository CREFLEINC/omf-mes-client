import { readEveryPage, type components } from '@omf-mes/api-client';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { fetchCodeValueList } from '../../patterns/code-value-list';
import { runRequest } from '../../patterns/request';
import { issueRequestKeys } from '../pop-issue-requests/queries';
import { printLabelKeys } from '../pop-label-print/label-list';
import {
  packsOf,
  productionIssueTypeOf,
  type GoodsIssueCreate,
  type PickingDetail,
  type Unit,
} from './model';

const PAGE_SIZE = 200;
const PAGE_LIMIT = 5;
const REFRESH_MS = 60_000;
const DETAIL_FRESH_MS = 30_000;
const ISSUE_TYPE = 'ISSUE_TYPE';

const keys = {
  all: ['pop-scan-issue'] as const,
  orders: (warehouseId: number) => ['pop-scan-issue', 'orders', warehouseId] as const,
  details: ['pop-scan-issue', 'detail'] as const,
  detail: (orderId: number) => ['pop-scan-issue', 'detail', orderId] as const,
  issued: (warehouseId: number) => ['pop-scan-issue', 'issued', warehouseId] as const,
  issuedLines: (issueId: number) => ['pop-scan-issue', 'issued-lines', issueId] as const,
};

export const useScanOrders = (warehouseId: number) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();
  const orders = {
    queryKey: keys.orders(warehouseId),
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const { rows, complete } = await readEveryPage(
        (page) =>
          runRequest(() =>
            client.GET('/logistics/picking-orders', {
              params: {
                query: {
                  warehouseId,
                  wholeLot: false,
                  sourceDocumentTypeCode: 'MATERIAL_ISSUE_REQUEST',
                  statusCode: 'REGISTERED',
                  issueWaiting: true,
                  sort: 'due',
                  page,
                  size: PAGE_SIZE,
                },
              },
              signal,
            }),
          ),
        PAGE_LIMIT,
      );

      return { ids: rows.map(({ pickingOrderId }) => pickingOrderId), isComplete: complete };
    },
  };
  const detailOf = (orderId: number) => ({
    queryKey: keys.detail(orderId),
    queryFn: ({ signal }: { signal: AbortSignal }): Promise<PickingDetail> =>
      runRequest(() =>
        client.GET('/logistics/picking-orders/{pickingOrderId}', {
          params: { path: { pickingOrderId: orderId } },
          signal,
        }),
      ),
  });
  const list = useQuery({ ...orders, refetchInterval: REFRESH_MS });
  const details = useQueries({
    queries: (list.data?.ids ?? []).map((orderId) => ({
      ...detailOf(orderId),
      staleTime: DETAIL_FRESH_MS,
      refetchInterval: REFRESH_MS,
    })),
  });
  const loaded = details.flatMap(({ data }) => (data === undefined ? [] : [data]));

  return {
    all: loaded,
    open: loaded.filter((detail) => packsOf(detail).length > 0),
    cutOffCount: list.data?.isComplete === false ? list.data.ids.length : null,
    isLoading: list.isPending || details.some(({ isPending }) => isPending),
    isFailed: list.isError || details.some(({ isError }) => isError),
    refetch: (): void => {
      void queryClient.invalidateQueries({ queryKey: keys.all });
    },
    readLatest: async (): Promise<PickingDetail[]> => {
      const { ids } = await queryClient.fetchQuery({ ...orders, staleTime: 0 });

      return Promise.all(
        ids.map((orderId) => queryClient.fetchQuery({ ...detailOf(orderId), staleTime: 0 })),
      );
    },
  };
};

export const useProductionIssueType = () => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: ['pop-scan-issue-type'],
    staleTime: Infinity,
    queryFn: async (context) =>
      productionIssueTypeOf(
        (await fetchCodeValueList(context, client, { codeGroupCode: ISSUE_TYPE })).items,
      ),
  });
};

export type IssueStep = { idempotencyKey: string; units: Unit[] } & (
  | { kind: 'cart'; body: components['schemas']['PickingCartIssue'] }
  | { kind: 'pack'; body: GoodsIssueCreate }
);

export interface IssueAttempt {
  orderId: number;
  workerNo: string;
  steps: IssueStep[];
}

export interface IssueOutcome {
  issuedUnits: Unit[];
  issueNos: string[];
  rest: IssueStep[];
  error: unknown;
}

export const useReadCart = () => {
  const { client } = useApiClient();

  return (pickingCartId: number) =>
    runRequest(() =>
      client.GET('/logistics/picking-carts/{pickingCartId}', {
        params: { path: { pickingCartId } },
      }),
    );
};

const useRefreshAfterWrite = () => {
  const queryClient = useQueryClient();

  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.all }),
      queryClient.invalidateQueries({ queryKey: issueRequestKeys.all }),
      queryClient.invalidateQueries({ queryKey: printLabelKeys.all }),
    ]);
};

export const usePostIssue = () => {
  const { client } = useApiClient();
  const refresh = useRefreshAfterWrite();

  const sendStep = async (step: IssueStep, workerNo: string): Promise<string[]> => {
    const params = {
      header: { 'Idempotency-Key': step.idempotencyKey, 'X-Worker-No': workerNo },
    };

    if (step.kind === 'cart') {
      const { items } = await runRequest(() =>
        client.POST('/logistics/picking-carts:issue', { params, body: step.body }),
      );

      return items.flatMap(({ goodsIssueNo }) => (goodsIssueNo === null ? [] : [goodsIssueNo]));
    }

    const { goodsIssue } = await runRequest(() =>
      client.POST('/logistics/goods-issues', { params, body: step.body }),
    );

    return [goodsIssue.goodsIssueNo];
  };

  return useMutation({
    mutationFn: async ({ workerNo, steps }: IssueAttempt): Promise<IssueOutcome> => {
      const issuedUnits: Unit[] = [];
      const issueNos: string[] = [];

      for (const [index, step] of steps.entries()) {
        try {
          issueNos.push(...(await sendStep(step, workerNo)));
          issuedUnits.push(...step.units);
        } catch (error) {
          return { issuedUnits, issueNos, rest: steps.slice(index), error };
        }
      }

      return { issuedUnits, issueNos, rest: [], error: null };
    },
    onSuccess: ({ error }) => {
      if (error === null) return refresh();
      void refresh();
    },
  });
};

export const useIssuedList = (warehouseId: number) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: keys.issued(warehouseId),
    refetchInterval: REFRESH_MS,
    queryFn: ({ signal }) =>
      readEveryPage(
        (page) =>
          runRequest(() =>
            client.GET('/logistics/goods-issues', {
              params: {
                query: {
                  sourceWarehouseId: warehouseId,
                  sourceDocumentTypeCode: 'PICKING_ORDER',
                  awaitingShopfloorReceiptOnly: true,
                  sort: 'issuedAt,desc',
                  page,
                  size: PAGE_SIZE,
                },
              },
              signal,
            }),
          ),
        PAGE_LIMIT,
      ),
  });
};

export const useIssuedLines = (goodsIssueId: number | null) => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: keys.issuedLines(goodsIssueId ?? 0),
    enabled: goodsIssueId !== null,
    queryFn: async ({ signal }) => {
      if (goodsIssueId === null) throw new Error('출고를 고르기 전에는 조회하지 않습니다.');

      const { items } = await runRequest(() =>
        client.GET('/logistics/goods-issues/{goodsIssueId}/lines', {
          params: { path: { goodsIssueId } },
          signal,
        }),
      );

      return items;
    },
  });
};

export const useCancelIssue = () => {
  const { client } = useApiClient();
  const refresh = useRefreshAfterWrite();

  return useMutation({
    mutationFn: ({
      goodsIssueId,
      cancelReason,
      workerNo,
      idempotencyKey,
    }: {
      goodsIssueId: number;
      cancelReason: string;
      workerNo: string;
      idempotencyKey: string;
    }) =>
      runRequest(() =>
        client.POST('/logistics/goods-issues/{goodsIssueId}:cancel', {
          params: {
            path: { goodsIssueId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { cancelReason },
        }),
      ),
    onSuccess: refresh,
    onError: () => {
      void refresh();
    },
  });
};
