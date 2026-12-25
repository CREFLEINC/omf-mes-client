import type { ApiClient, components } from '@omf-mes/api-client';
import { useQueries, useQuery, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import type { ReceiptFilterQuery } from './filters';
import { isTruncated } from './lookups';
import type { BalanceSource } from './on-hand';
import {
  pickReturnDisposition,
  type LotReturnDispositions,
  type ReturnDisposition,
} from './return-source';
import {
  toBalanceView,
  toReceiptLineView,
  toReceiptView,
  type ReceiptDetailResult,
  type ReceiptListResult,
} from './types';
import { RETURN_FORM_FIELDS } from './validation';

type Client = ApiClient['client'];

export type ReceiptListQuery = ReceiptFilterQuery & {
  page?: number;
  size?: number;
};

const RECEIPT_LIST_KEY = ['supplier-return-goods-receipts', 'list'] as const;

export const receiptKeys = {
  list: (query: ReceiptListQuery) => [...RECEIPT_LIST_KEY, query] as const,
  detail: (goodsReceiptId: number | null) =>
    ['supplier-return-goods-receipts', 'detail', goodsReceiptId] as const,
  codeValues: (codeGroupCode: string) => ['supplier-return-code-values', codeGroupCode] as const,
};

export const useSupplierReturnCodeValues = (
  codeGroupCode: string,
): UseQueryResult<components['schemas']['CodeValue'][]> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: receiptKeys.codeValues(codeGroupCode),
    queryFn: () =>
      runRequest(() =>
        client.GET('/mdm/code-values', {
          params: { query: { codeGroupCode, page: 1, size: 200 } },
        }),
      ).then((response) => response.items),
  });
};

export const BALANCE_PAGE_SIZE = 200;

const BALANCE_KEY = ['supplier-return-balances'] as const;

export const balanceKeys = {
  onHand: (warehouseId: number, itemId: number) => [...BALANCE_KEY, warehouseId, itemId] as const,
};

const fetchGoodsReceipts = async (
  client: Client,
  query: ReceiptListQuery,
): Promise<ReceiptListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/goods-receipts', { params: { query } }),
  );

  return { items: data.items.map(toReceiptView), page: data.page };
};

export const useGoodsReceipts = (query: ReceiptListQuery): UseQueryResult<ReceiptListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: receiptKeys.list(query),
    queryFn: () => fetchGoodsReceipts(client, query),
  });
};

const fetchGoodsReceiptDetail = async (
  client: Client,
  goodsReceiptId: number,
): Promise<ReceiptDetailResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/goods-receipts/{goodsReceiptId}', {
      params: { path: { goodsReceiptId } },
    }),
  );

  return {
    receipt: toReceiptView(data.goodsReceipt),
    lines: data.lines.map(toReceiptLineView),
    inboundReceiptId:
      data.goodsReceipt.sourceDocumentTypeCode === 'INBOUND_RECEIPT'
        ? (data.goodsReceipt.sourceDocumentId ?? null)
        : null,
  };
};

export const useGoodsReceiptDetail = (
  goodsReceiptId: number | null,
): UseQueryResult<ReceiptDetailResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: receiptKeys.detail(goodsReceiptId),
    enabled: goodsReceiptId !== null,
    queryFn: () => {
      if (goodsReceiptId === null) {
        throw new Error('입고 전표를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return fetchGoodsReceiptDetail(client, goodsReceiptId);
    },
  });
};

export interface BalanceLookupResult extends BalanceSource {
  refetch: () => void;
}

const EMPTY_ITEM_BALANCES: BalanceSource['items'] = [];

export const useOnHandBalances = (
  warehouseId: number | null,
  itemIds: readonly number[],
): BalanceLookupResult => {
  const { client } = useApiClient();

  const uniqueItemIds = [...new Set(itemIds)].sort((left, right) => left - right);

  const results = useQueries({
    queries: uniqueItemIds.map((itemId) => ({
      queryKey: balanceKeys.onHand(warehouseId ?? 0, itemId),
      enabled: warehouseId !== null,
      queryFn: () => {
        if (warehouseId === null) {
          throw new Error('입고 전표를 고르기 전에는 재고 잔액을 조회하지 않습니다.');
        }

        return runRequest(() =>
          client.GET('/inventory/balances', {
            params: {
              query: {
                warehouseId,
                itemId,
                groupBy: 'LOCATION',
                includeZero: true,
                size: BALANCE_PAGE_SIZE,
              },
            },
          }),
        );
      },
    })),
  });

  const items: BalanceSource['items'] =
    warehouseId === null
      ? EMPTY_ITEM_BALANCES
      : uniqueItemIds.map((itemId, index) => {
          const result = results[index];
          const data = result?.data;

          return {
            itemId,
            entries: data?.items.map(toBalanceView) ?? [],
            isLoading: result?.isPending ?? true,
            isError: result?.isError ?? false,
            truncated: data !== undefined && isTruncated(data.page, data.items.length),
          };
        });

  return {
    items,
    isError: results.some((result) => result.isError),
    truncated: items.some((item) => item.truncated),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

const RETURN_DISPOSITION_KEY = ['supplier-return-dispositions'] as const;
const RETURN_DISPOSITION_PAGE_SIZE = 50;

export interface LotReturnDispositionLookup {
  byLot: LotReturnDispositions;
  isLoading: boolean;
  refetch: () => void;
}

export const useLotReturnDispositions = (lotIds: readonly number[]): LotReturnDispositionLookup => {
  const { client } = useApiClient();
  const uniqueLotIds = [...new Set(lotIds)].sort((left, right) => left - right);

  const results = useQueries({
    queries: uniqueLotIds.map((lotId) => ({
      queryKey: [...RETURN_DISPOSITION_KEY, lotId] as const,
      queryFn: async (): Promise<ReturnDisposition | null> => {
        const data = await runRequest(() =>
          client.GET('/quality/disposition-decisions', {
            params: {
              query: {
                dispositionTypeCode: 'RETURN',
                lotId,
                page: 1,
                size: RETURN_DISPOSITION_PAGE_SIZE,
              },
            },
          }),
        );

        return (
          pickReturnDisposition(
            data.items.map((item) => ({
              dispositionDecisionId: item.dispositionDecisionId,
              decisionQty: item.decisionQty,
              followUpQty: item.followUpQty,
              returnPlanCode: item.returnPlanCode ?? null,
              isInterplantReturn: item.returnMethodCode === 'INTERPLANT_RETURN',
            })),
          ) ?? null
        );
      },
    })),
  });

  const byLot = new Map<number, ReturnDisposition>();
  uniqueLotIds.forEach((lotId, index) => {
    const disposition = results[index]?.data;
    if (disposition != null) byLot.set(lotId, disposition);
  });

  return {
    byLot,
    isLoading: results.some((result) => result.isPending),
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];
type GoodsIssueDetailResponse = components['schemas']['GoodsIssueDetailResponse'];

export interface SupplierReturnPostOptions {
  goodsReceiptId: number | null;
  onSuccess: (data: GoodsIssueDetailResponse) => void;
}

export const useSupplierReturnPost = (
  options: SupplierReturnPostOptions,
): MasterWriteResult<GoodsIssueCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<GoodsIssueCreate, GoodsIssueDetailResponse>({
    request: (body, headers) =>
      client.POST('/logistics/goods-issues', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [
      RECEIPT_LIST_KEY,
      receiptKeys.detail(options.goodsReceiptId),
      BALANCE_KEY,
      RETURN_DISPOSITION_KEY,
    ],
    knownFields: RETURN_FORM_FIELDS,
    onSuccess: options.onSuccess,
  });
};

export const isReceiptNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};
