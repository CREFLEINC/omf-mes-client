import { isForbidden, type ApiClient, type components } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import type { Submission } from './approval-progress';
import type { ReceiptFilterQuery } from './filters';
import type { IssueFilterQuery } from './history-filters';
import { isTruncated } from './lookups';
import type { BalanceSource } from './on-hand';
import {
  toBalanceView,
  toIssueDetailResult,
  toIssueView,
  toReceiptLineView,
  toReceiptView,
  type ApprovalRequestDetailResponse,
  type IssueDetailResult,
  type IssueListResult,
  type IssueView,
  type ReceiptDetailResult,
  type ReceiptListResult,
} from './types';
import { DISPOSAL_FORM_FIELDS, POST_FORM_FIELDS, SUBMIT_FORM_FIELDS } from './validation';

type Client = ApiClient['client'];

export type ReceiptListQuery = ReceiptFilterQuery & {
  page?: number;
  size?: number;
};

const RECEIPT_LIST_KEY = ['disposal-issue-goods-receipts', 'list'] as const;

export const receiptKeys = {
  list: (query: ReceiptListQuery) => [...RECEIPT_LIST_KEY, query] as const,
  detail: (goodsReceiptId: number | null) =>
    ['disposal-issue-goods-receipts', 'detail', goodsReceiptId] as const,
};

export type IssueListQuery = IssueFilterQuery & {
  page?: number;
  size?: number;
};

const ISSUE_ROOT_KEY = 'disposal-issue-goods-issues';

export const issueKeys = {
  all: [ISSUE_ROOT_KEY] as const,
  list: (query: IssueListQuery) => [ISSUE_ROOT_KEY, 'list', query] as const,
  detail: (goodsIssueId: number | null) => [ISSUE_ROOT_KEY, 'detail', goodsIssueId] as const,
};

export const approvalKeys = {
  all: ['disposal-issue-approval-requests'] as const,
  detail: (approvalRequestId: number | null) =>
    ['disposal-issue-approval-requests', 'detail', approvalRequestId] as const,
};

export const BALANCE_PAGE_SIZE = 200;

const BALANCE_KEY = ['disposal-issue-balances'] as const;

export const balanceKeys = {
  all: BALANCE_KEY,
  onHand: (warehouseId: number, itemId: number) => [...BALANCE_KEY, warehouseId, itemId] as const,
};

const fetchGoodsReceipts = async (
  client: Client,
  query: ReceiptListQuery,
  signal?: AbortSignal,
): Promise<ReceiptListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/goods-receipts', { params: { query }, signal }),
  );

  return { items: data.items.map(toReceiptView), page: data.page };
};

export const useGoodsReceipts = (
  query: ReceiptListQuery,
  enabled: boolean,
): UseQueryResult<ReceiptListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: receiptKeys.list(query),
    enabled,
    queryFn: ({ signal }) => fetchGoodsReceipts(client, query, signal),
  });
};

const fetchGoodsReceiptDetail = async (
  client: Client,
  goodsReceiptId: number,
  signal?: AbortSignal,
): Promise<ReceiptDetailResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/goods-receipts/{goodsReceiptId}', {
      params: { path: { goodsReceiptId } },
      signal,
    }),
  );

  return {
    receipt: toReceiptView(data.goodsReceipt),
    lines: data.lines.map(toReceiptLineView),
  };
};

export const useGoodsReceiptDetail = (
  goodsReceiptId: number | null,
  enabled: boolean,
): UseQueryResult<ReceiptDetailResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: receiptKeys.detail(goodsReceiptId),
    enabled: enabled && goodsReceiptId !== null,
    queryFn: ({ signal }) => {
      if (goodsReceiptId === null) {
        throw new Error('입고 전표를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return fetchGoodsReceiptDetail(client, goodsReceiptId, signal);
    },
  });
};

const fetchGoodsIssues = async (
  client: Client,
  query: IssueListQuery,
  signal?: AbortSignal,
): Promise<IssueListResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/goods-issues', { params: { query }, signal }),
  );

  return { items: data.items.map(toIssueView), page: data.page };
};

export const useGoodsIssues = (
  query: IssueListQuery,
  enabled: boolean,
): UseQueryResult<IssueListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueKeys.list(query),
    enabled,
    queryFn: ({ signal }) => fetchGoodsIssues(client, query, signal),
  });
};

export const fetchGoodsIssueDetail = async (
  client: Client,
  goodsIssueId: number,
): Promise<IssueDetailResult> => {
  const data = await runRequest(() =>
    client.GET('/logistics/goods-issues/{goodsIssueId}', {
      params: { path: { goodsIssueId } },
    }),
  );

  return toIssueDetailResult(data);
};

export const useGoodsIssueDetail = (
  goodsIssueId: number | null,
  enabled: boolean,
): UseQueryResult<IssueDetailResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: issueKeys.detail(goodsIssueId),
    enabled: enabled && goodsIssueId !== null,
    queryFn: () => {
      if (goodsIssueId === null) {
        throw new Error('품의를 고르기 전에는 상세를 조회하지 않습니다.');
      }

      return fetchGoodsIssueDetail(client, goodsIssueId);
    },
  });
};

export const useApprovalRequest = (
  submission: Submission,
  enabled: boolean,
): UseQueryResult<ApprovalRequestDetailResponse> => {
  const { client } = useApiClient();
  const approvalRequestId = submission.kind === 'submitted' ? submission.approvalRequestId : null;

  return useQuery({
    queryKey: approvalKeys.detail(approvalRequestId),
    enabled: enabled && approvalRequestId !== null,
    queryFn: ({ signal }) => {
      if (approvalRequestId === null) {
        throw new Error('상신되지 않은 품의의 결재 진행은 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET('/app/approval-requests/{approvalRequestId}', {
          params: { path: { approvalRequestId } },
          signal,
        }),
      );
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
      queryFn: ({ signal }) => {
        if (warehouseId === null) {
          throw new Error('입고 전표를 고르기 전에는 재고 잔액을 조회하지 않습니다.');
        }

        return runRequest(() =>
          client.GET('/inventory/balances', {
            params: {
              query: {
                warehouseId,
                itemId,
                groupBy: 'LOT',
                includeZero: true,
                size: BALANCE_PAGE_SIZE,
              },
            },
            signal,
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

export const isReceiptNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export const isIssueNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export const isApprovalForbidden = (error: unknown): boolean => {
  return isForbidden(toApiError(error));
};

export const isApprovalNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

type GoodsIssueCreate = components['schemas']['GoodsIssueCreate'];
type GoodsIssueDetailResponse = components['schemas']['GoodsIssueDetailResponse'];
type ApprovalRequestCreate = components['schemas']['ApprovalRequestCreate'];
type ApprovalRequestRef = components['schemas']['ApprovalRequestRef'];
type PostRequest = components['schemas']['PostRequest'];
type GoodsIssueResponse = components['schemas']['GoodsIssue'];

export const issueDetailPath = (goodsIssueId: number): string =>
  `/logistics/goods-issues/${String(goodsIssueId)}`;

export const useIssueDetailFetcher = (): ((goodsIssueId: number) => Promise<IssueDetailResult>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return (goodsIssueId) =>
    queryClient.fetchQuery({
      queryKey: issueKeys.detail(goodsIssueId),
      queryFn: () => fetchGoodsIssueDetail(client, goodsIssueId),
    });
};

export interface CreateGoodsIssueOptions {
  onSuccess: (data: IssueDetailResult) => void;
}

export const useCreateGoodsIssue = (
  options: CreateGoodsIssueOptions,
): MasterWriteResult<GoodsIssueCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<GoodsIssueCreate, GoodsIssueDetailResponse>({
    request: (body, headers) =>
      client.POST('/logistics/goods-issues', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body,
      }),
    etagPath: null,
    invalidateKeys: [issueKeys.all],
    knownFields: DISPOSAL_FORM_FIELDS,
    onSuccess: (data) => {
      options.onSuccess(toIssueDetailResult(data));
    },
  });
};

const APPROVAL_INBOX_KEY = ['approval-requests'] as const;

export interface RequestApprovalOptions {
  goodsIssueId: number | null;
  onSuccess: (data: ApprovalRequestRef) => void;
}

export const useRequestApproval = (
  options: RequestApprovalOptions,
): MasterWriteResult<ApprovalRequestCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<ApprovalRequestCreate, ApprovalRequestRef>({
    request: (body, headers) => {
      if (options.goodsIssueId === null) {
        throw new Error('상신할 전표를 고르기 전에는 상신하지 않습니다.');
      }

      return client.POST('/logistics/goods-issues/{goodsIssueId}:request-approval', {
        params: {
          path: { goodsIssueId: options.goodsIssueId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      });
    },
    etagPath: options.goodsIssueId === null ? null : issueDetailPath(options.goodsIssueId),
    invalidateKeys: [issueKeys.all, approvalKeys.all, APPROVAL_INBOX_KEY],
    knownFields: SUBMIT_FORM_FIELDS,
    onSuccess: options.onSuccess,
  });
};

export interface PostGoodsIssueOptions {
  goodsIssueId: number | null;
  onSuccess: (data: IssueView) => void;
}

export const usePostGoodsIssue = (
  options: PostGoodsIssueOptions,
): MasterWriteResult<PostRequest> => {
  const { client } = useApiClient();

  return useMasterWrite<PostRequest, GoodsIssueResponse>({
    request: (body, headers) => {
      if (options.goodsIssueId === null) {
        throw new Error('처리할 품의를 고르기 전에는 전기하지 않습니다.');
      }

      return client.POST('/logistics/goods-issues/{goodsIssueId}:post', {
        params: {
          path: { goodsIssueId: options.goodsIssueId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      });
    },
    etagPath: options.goodsIssueId === null ? null : issueDetailPath(options.goodsIssueId),
    invalidateKeys: [issueKeys.all, approvalKeys.all, balanceKeys.all],
    knownFields: POST_FORM_FIELDS,
    onSuccess: (data) => {
      options.onSuccess(toIssueView(data));
    },
  });
};
