import { readEveryPage } from '@omf-mes/api-client';
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { toPlantParts } from '../../patterns/plant-time';
import { runRequest } from '../../patterns/request';
import type { GoodsIssue } from '../material-picking/issue-cancel';
import type { PickingOrder } from '../material-picking/picking';
import { scannedIssueKey, waitingIssueKeys } from './queries';
import { isCancelled, type ShopfloorReceipt } from './receipt-cancel';

const LIST_SIZE = 200;
const LIST_PAGE_LIMIT = 10;

export interface ReceiptPeriod {
  warehouseId: number;
  from: string;
  to: string;
}

interface PeriodReceipts {
  receipts: ShopfloorReceipt[];
  isComplete: boolean;
}

const RECEIPTS_KEY = 'shopfloor-receipts-of-period';

const receiptsKey = ({ warehouseId, from, to }: ReceiptPeriod) =>
  [RECEIPTS_KEY, warehouseId, from, to] as const;

const readUntil = async <Row>(
  read: (page: number) => Promise<{ items: Row[]; page: { total: number } }>,
  isEnough: (items: readonly Row[]) => boolean,
) => {
  const { rows, complete } = await readEveryPage(async (page) => {
    const { items, page: found } = await read(page);

    return { items, page: { total: isEnough(items) ? 0 : found.total } };
  }, LIST_PAGE_LIMIT);

  return { rows, isComplete: complete };
};

const dateOf = (receipt: ShopfloorReceipt): string => toPlantParts(receipt.receivedAt)?.date ?? '';

// 서버에 기간 조건이 없어 최근 수령부터 읽다가 한 쪽이 모두 기간보다 이르면 멈춘다
export const useReceiptsOfPeriod = (
  period: ReceiptPeriod,
  enabled: boolean,
): UseQueryResult<PeriodReceipts> => {
  const { client } = useApiClient();
  const { warehouseId, from, to } = period;

  return useQuery({
    queryKey: receiptsKey(period),
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const { rows, isComplete } = await readUntil(
        (page) =>
          runRequest(() =>
            client.GET('/logistics/shopfloor-receipts', {
              params: { query: { destinationWarehouseId: warehouseId, page, size: LIST_SIZE } },
              signal,
            }),
          ),
        (items) => items.every((receipt) => dateOf(receipt) < from),
      );

      return {
        receipts: rows
          .filter((receipt) => from <= dateOf(receipt) && dateOf(receipt) <= to)
          .sort((a, b) => Date.parse(b.receivedAt) - Date.parse(a.receivedAt)),
        isComplete,
      };
    },
  });
};

const REQUESTS_KEY = 'shopfloor-receipt-requests-of-period';

export const useRequestsOfPeriod = (
  { warehouseId, from, to }: ReceiptPeriod,
  enabled: boolean,
): UseQueryResult<{ orders: PickingOrder[]; isComplete: boolean }> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: [REQUESTS_KEY, warehouseId, from, to],
    enabled,
    staleTime: 0,
    refetchOnMount: 'always',
    queryFn: async ({ signal }) => {
      const { rows, complete } = await readEveryPage(
        (page) =>
          runRequest(() =>
            client.GET('/logistics/picking-orders', {
              params: {
                query: {
                  toWarehouseId: warehouseId,
                  shopfloorReceivedFrom: from,
                  shopfloorReceivedTo: to,
                  page,
                  size: LIST_SIZE,
                },
              },
              signal,
            }),
          ),
        LIST_PAGE_LIMIT,
      );

      return { orders: rows, isComplete: complete };
    },
  });
};

export const useIssuesOfReceipts = (
  { warehouseId, to }: ReceiptPeriod,
  receipts: readonly ShopfloorReceipt[],
): UseQueryResult<ReadonlyMap<number, GoodsIssue>> => {
  const { client } = useApiClient();
  const wanted = [...new Set(receipts.map((receipt) => receipt.goodsIssueId))].sort(
    (a, b) => a - b,
  );

  return useQuery({
    queryKey: ['shopfloor-receipt-issues', warehouseId, to, wanted],
    enabled: wanted.length > 0,
    queryFn: async ({ signal }) => {
      const missing = new Set(wanted);
      const { rows } = await readUntil(
        (page) =>
          runRequest(() =>
            client.GET('/logistics/goods-issues', {
              params: {
                query: {
                  destinationWarehouseId: warehouseId,
                  sourceDocumentTypeCode: 'PICKING_ORDER',
                  issuedAtTo: to,
                  sort: 'issuedAt,desc',
                  page,
                  size: LIST_SIZE,
                },
              },
              signal,
            }),
          ),
        (items) => {
          for (const issue of items) missing.delete(issue.goodsIssueId);
          return missing.size === 0;
        },
      );

      return new Map(rows.map((issue) => [issue.goodsIssueId, issue]));
    },
  });
};

export interface CancelReceiptVariables {
  shopfloorReceiptId: number;
  versionNo: number;
  cancelReason: string;
  workerNo: string;
  idempotencyKey: string;
}

export const useCancelReceipt = (period: ReceiptPeriod) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  const { mutateAsync, isPending } = useMutation({
    mutationFn: ({
      shopfloorReceiptId,
      versionNo,
      cancelReason,
      workerNo,
      idempotencyKey,
    }: CancelReceiptVariables) =>
      runRequest(() =>
        client.POST('/logistics/shopfloor-receipts/{shopfloorReceiptId}:cancel', {
          params: {
            path: { shopfloorReceiptId },
            header: { 'Idempotency-Key': idempotencyKey, 'X-Worker-No': workerNo },
          },
          body: { versionNo, cancelReason },
        }),
      ),
    onSuccess: () => {
      void queryClient.resetQueries({ queryKey: waitingIssueKeys.all });
    },
    onSettled: () => {
      queryClient.removeQueries({ queryKey: scannedIssueKey });
      void queryClient.invalidateQueries({ queryKey: ['putaway-tasks'] });
      void queryClient.invalidateQueries({ queryKey: [REQUESTS_KEY] });
      return queryClient.invalidateQueries({ queryKey: [RECEIPTS_KEY] });
    },
  });

  const isKnownCancelled = (shopfloorReceiptId: number): boolean => {
    const state = queryClient.getQueryState<PeriodReceipts>(receiptsKey(period));

    return (
      state?.status === 'success' &&
      state.data?.receipts.some(
        (each) => each.shopfloorReceiptId === shopfloorReceiptId && isCancelled(each),
      ) === true
    );
  };

  return { cancel: mutateAsync, busy: isPending, isKnownCancelled };
};
