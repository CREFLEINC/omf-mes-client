import { isForbidden, type ApiClient, type components } from '@omf-mes/api-client';
import { useQueries, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { useMasterWrite, type MasterWriteResult } from '../../patterns/master';
import { runRequest, toApiError } from '../../patterns/request';
import { useStockScopeItemTypes } from '../../patterns/stock-scope';
import { ADJUST_FORM_FIELDS } from './adjust-request';
import type { Submission } from './approval-progress';
import { toBalanceRow, type BalanceRow, type BalanceSource } from './balances';
import type { AdjustmentFilterQuery } from './history-filters';
import { POST_FORM_FIELDS } from './post-request';
import { SUBMIT_FORM_FIELDS } from './reason-draft';
import {
  toAdjustmentDetailView,
  toAdjustmentSummaryView,
  toCountOptionView,
  toCountVarianceLineView,
  toCreatedAdjustmentResult,
  toPostedAdjustmentView,
} from './types';
import type {
  AdjustmentDetailView,
  AdjustmentSummaryView,
  ApprovalRequestDetailResponse,
  CountOptionView,
  CountVarianceLineView,
  CreatedAdjustmentResult,
  PageMeta,
  PostedAdjustmentView,
} from './types';

type Client = ApiClient['client'];
type InventoryAdjustmentCreate = components['schemas']['InventoryAdjustmentCreate'];
type InventoryAdjustmentDetailResponse = components['schemas']['InventoryAdjustmentDetailResponse'];
type ApprovalRequestCreate = components['schemas']['ApprovalRequestCreate'];
type ApprovalRequestRef = components['schemas']['ApprovalRequestRef'];
type PostRequest = components['schemas']['PostRequest'];
type InventoryAdjustmentResponse = components['schemas']['InventoryAdjustment'];

export const stockAdjustKeys = {
  counts: ['stock-adjust', 'counts'] as const,
  varianceLinesAll: ['stock-adjust', 'variance-lines'] as const,
  varianceLines: (inventoryCountId: number | null): readonly unknown[] =>
    ['stock-adjust', 'variance-lines', inventoryCountId] as const,
  balances: (warehouseId: number, locationId: number): readonly unknown[] =>
    ['stock-adjust', 'balances', warehouseId, locationId] as const,
  details: ['stock-adjust', 'adjustment'] as const,
  detail: (inventoryAdjustmentId: number): readonly unknown[] =>
    ['stock-adjust', 'adjustment', inventoryAdjustmentId] as const,
  approvalRequest: (approvalRequestId: number | null): readonly unknown[] =>
    ['stock-adjust', 'approval-request', approvalRequestId] as const,
  history: ['stock-adjust', 'history'] as const,
  historyList: (query: AdjustmentListQuery): readonly unknown[] =>
    ['stock-adjust', 'history', 'list', query] as const,
  historyDetail: (inventoryAdjustmentId: number | null): readonly unknown[] =>
    ['stock-adjust', 'history', 'detail', inventoryAdjustmentId] as const,
};

const APPROVAL_INBOX_KEY = ['approval-requests'] as const;

export interface CountListResult {
  counts: CountOptionView[];
  truncated: boolean;
}

const fetchCounts = async (
  client: Client,
  itemTypeCode: string[] | undefined,
): Promise<CountListResult> => {
  const data = await runRequest(() =>
    client.GET(
      '/inventory/counts',
      itemTypeCode === undefined ? {} : { params: { query: { itemTypeCode } } },
    ),
  );

  return {
    counts: data.items.map(toCountOptionView),
    truncated: isTruncated(data.page, data.items.length),
  };
};

const isTruncated = (page: PageMeta, shown: number): boolean => page.total > shown;

export const useInventoryCounts = (): UseQueryResult<CountListResult> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();

  return useQuery({
    queryKey: [...stockAdjustKeys.counts, itemTypeCode],
    queryFn: () => fetchCounts(client, itemTypeCode),
  });
};

export const VARIANCE_LINE_PAGE_SIZE = 200;

export interface CountVarianceLinesResult {
  lines: CountVarianceLineView[];
  truncated: boolean;
  total: number;
}

export const fetchVarianceLines = async (
  client: Client,
  inventoryCountId: number,
  signal?: AbortSignal,
): Promise<CountVarianceLinesResult> => {
  const data = await runRequest(() =>
    client.GET('/inventory/counts/{inventoryCountId}/lines', {
      params: {
        path: { inventoryCountId },
        query: { varianceOnly: true, size: VARIANCE_LINE_PAGE_SIZE },
      },
      signal,
    }),
  );

  return {
    lines: data.items.map(toCountVarianceLineView),
    truncated: isTruncated(data.page, data.items.length),
    total: data.page.total,
  };
};

export const useCountVarianceLines = (
  inventoryCountId: number | null,
): UseQueryResult<CountVarianceLinesResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockAdjustKeys.varianceLines(inventoryCountId),
    enabled: inventoryCountId !== null,
    queryFn: ({ signal }) => {
      if (inventoryCountId === null) {
        throw new Error('대상 실사가 없으면 실사 차이를 조회하지 않습니다.');
      }

      return fetchVarianceLines(client, inventoryCountId, signal);
    },
  });
};

const fetchLocationBalance = async (
  client: Client,
  warehouseId: number,
  locationId: number,
  itemTypeCode: string[] | undefined,
  signal?: AbortSignal,
): Promise<BalanceRow[]> => {
  const data = await runRequest(() =>
    client.GET('/inventory/balances', {
      params: {
        query: {
          ...(itemTypeCode === undefined ? {} : { itemTypeCode }),
          warehouseId,
          locationId,
          groupBy: 'LOT',
          includeZero: true,
        },
      },
      signal,
    }),
  );

  return data.items.map(toBalanceRow);
};

export type BalanceSources = Readonly<Record<number, BalanceSource>>;

export interface LocationBalancesResult {
  sources: BalanceSources;
  refetch: () => void;
}

export const useLocationBalances = (
  warehouseId: number | null,
  locationIds: readonly number[],
): LocationBalancesResult => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();

  const uniqueLocationIds = [...new Set(locationIds)].sort((left, right) => left - right);
  const enabled = warehouseId !== null;

  const results = useQueries({
    queries: uniqueLocationIds.map((locationId) => ({
      queryKey: [...stockAdjustKeys.balances(warehouseId ?? 0, locationId), itemTypeCode],
      enabled,
      queryFn: ({ signal }) => {
        if (warehouseId === null) {
          throw new Error('대상 창고를 알기 전에는 장부를 조회하지 않습니다.');
        }

        return fetchLocationBalance(client, warehouseId, locationId, itemTypeCode, signal);
      },
    })),
  });

  const sources: Record<number, BalanceSource> = {};

  uniqueLocationIds.forEach((locationId, index) => {
    const result = results[index];

    sources[locationId] = {
      rows: result?.data ?? [],
      isAsked: enabled,
      isLoading: enabled && (result?.isPending ?? true),
      isError: result?.isError ?? false,
    };
  });

  return {
    sources,
    refetch: () => {
      for (const result of results) void result.refetch();
    },
  };
};

export const UNASKED_BALANCE: BalanceSource = {
  rows: [],
  isAsked: false,
  isLoading: false,
  isError: false,
};

export interface AdjustmentListQuery extends AdjustmentFilterQuery {
  page?: number;
  itemTypeCode?: string[];
  size?: number;
}

export interface AdjustmentListResult {
  items: AdjustmentSummaryView[];
  page: PageMeta;
}

const fetchAdjustments = async (
  client: Client,
  query: AdjustmentListQuery,
  signal?: AbortSignal,
): Promise<AdjustmentListResult> => {
  const data = await runRequest(() =>
    client.GET('/inventory/adjustments', { params: { query }, signal }),
  );

  return { items: data.items.map(toAdjustmentSummaryView), page: data.page };
};

export const useStockAdjustments = (
  query: AdjustmentListQuery,
  enabled: boolean,
): UseQueryResult<AdjustmentListResult> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();
  const scoped = itemTypeCode === undefined ? query : { ...query, itemTypeCode };

  return useQuery({
    queryKey: stockAdjustKeys.historyList(scoped),
    enabled,
    queryFn: ({ signal }) => fetchAdjustments(client, scoped, signal),
  });
};

const fetchAdjustmentHistoryDetail = async (
  client: Client,
  inventoryAdjustmentId: number,
  signal?: AbortSignal,
): Promise<AdjustmentDetailView> => {
  const data = await runRequest(() =>
    client.GET('/inventory/adjustments/{inventoryAdjustmentId}', {
      params: { path: { inventoryAdjustmentId } },
      signal,
    }),
  );

  return toAdjustmentDetailView(data);
};

export const useAdjustmentHistoryDetail = (
  inventoryAdjustmentId: number | null,
  enabled: boolean,
): UseQueryResult<AdjustmentDetailView> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: stockAdjustKeys.historyDetail(inventoryAdjustmentId),
    enabled: enabled && inventoryAdjustmentId !== null,
    queryFn: ({ signal }) => {
      if (inventoryAdjustmentId === null) {
        throw new Error('고른 조정 전표가 없으면 상세를 조회하지 않습니다.');
      }

      return fetchAdjustmentHistoryDetail(client, inventoryAdjustmentId, signal);
    },
  });
};

export const isAdjustmentNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};

export interface CreateStockAdjustmentOptions {
  onSuccess: (result: CreatedAdjustmentResult) => void;
}

export const useCreateStockAdjustment = (
  options: CreateStockAdjustmentOptions,
): MasterWriteResult<InventoryAdjustmentCreate> => {
  const { client } = useApiClient();
  const itemTypeCode = useStockScopeItemTypes();

  return useMasterWrite<InventoryAdjustmentCreate, InventoryAdjustmentDetailResponse>({
    request: (body, headers) =>
      client.POST('/inventory/adjustments', {
        params: { header: { 'Idempotency-Key': headers['Idempotency-Key'] } },
        body: itemTypeCode === undefined ? body : { ...body, itemTypeCode },
      }),
    etagPath: null,
    invalidateKeys: [stockAdjustKeys.history],
    knownFields: ADJUST_FORM_FIELDS,
    onSuccess: (data) => {
      options.onSuccess(toCreatedAdjustmentResult(data));
    },
  });
};

export const detailPathOf = (inventoryAdjustmentId: number): string =>
  `/inventory/adjustments/${String(inventoryAdjustmentId)}`;

const fetchAdjustmentDetail = async (
  client: Client,
  inventoryAdjustmentId: number,
): Promise<CreatedAdjustmentResult> => {
  const data = await runRequest(() =>
    client.GET('/inventory/adjustments/{inventoryAdjustmentId}', {
      params: { path: { inventoryAdjustmentId } },
    }),
  );

  return toCreatedAdjustmentResult(data);
};

export const useAdjustmentDetailFetcher = (): ((
  inventoryAdjustmentId: number,
) => Promise<CreatedAdjustmentResult>) => {
  const { client } = useApiClient();
  const queryClient = useQueryClient();

  return (inventoryAdjustmentId) =>
    queryClient.fetchQuery({
      queryKey: stockAdjustKeys.detail(inventoryAdjustmentId),
      queryFn: () => fetchAdjustmentDetail(client, inventoryAdjustmentId),
      staleTime: 0,
    });
};

export interface RequestApprovalOptions {
  inventoryAdjustmentId: number | null;
  onSuccess: (data: ApprovalRequestRef) => void;
}

export const useRequestAdjustmentApproval = (
  options: RequestApprovalOptions,
): MasterWriteResult<ApprovalRequestCreate> => {
  const { client } = useApiClient();

  return useMasterWrite<ApprovalRequestCreate, ApprovalRequestRef>({
    request: (body, headers) => {
      if (options.inventoryAdjustmentId === null) {
        throw new Error('만들어진 조정 전표가 없으면 결재에 올리지 않습니다.');
      }

      return client.POST('/inventory/adjustments/{inventoryAdjustmentId}:request-approval', {
        params: {
          path: { inventoryAdjustmentId: options.inventoryAdjustmentId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      });
    },
    etagPath:
      options.inventoryAdjustmentId === null ? null : detailPathOf(options.inventoryAdjustmentId),
    invalidateKeys:
      options.inventoryAdjustmentId === null
        ? [stockAdjustKeys.history, APPROVAL_INBOX_KEY]
        : [
            stockAdjustKeys.detail(options.inventoryAdjustmentId),
            stockAdjustKeys.history,
            APPROVAL_INBOX_KEY,
          ],
    knownFields: SUBMIT_FORM_FIELDS,
    onSuccess: options.onSuccess,
  });
};

export interface PostAdjustmentOptions {
  inventoryAdjustmentId: number | null;
  onSuccess: (posted: PostedAdjustmentView) => void;
}

export const usePostStockAdjustment = (
  options: PostAdjustmentOptions,
): MasterWriteResult<PostRequest> => {
  const { client } = useApiClient();

  return useMasterWrite<PostRequest, InventoryAdjustmentResponse>({
    request: (body, headers) => {
      if (options.inventoryAdjustmentId === null) {
        throw new Error('만들어진 조정 전표가 없으면 전기하지 않습니다.');
      }

      return client.POST('/inventory/adjustments/{inventoryAdjustmentId}:post', {
        params: {
          path: { inventoryAdjustmentId: options.inventoryAdjustmentId },
          header: {
            'Idempotency-Key': headers['Idempotency-Key'],
            'If-Match': headers['If-Match'] ?? '',
          },
        },
        body,
      });
    },
    etagPath:
      options.inventoryAdjustmentId === null ? null : detailPathOf(options.inventoryAdjustmentId),
    invalidateKeys:
      options.inventoryAdjustmentId === null
        ? [stockAdjustKeys.history]
        : [stockAdjustKeys.detail(options.inventoryAdjustmentId), stockAdjustKeys.history],
    knownFields: POST_FORM_FIELDS,
    onSuccess: (data) => {
      options.onSuccess(toPostedAdjustmentView(data));
    },
  });
};

export const useApprovalRequest = (
  submission: Submission,
): UseQueryResult<ApprovalRequestDetailResponse> => {
  const { client } = useApiClient();
  const approvalRequestId = submission.kind === 'submitted' ? submission.approvalRequestId : null;

  return useQuery({
    queryKey: stockAdjustKeys.approvalRequest(approvalRequestId),
    enabled: approvalRequestId !== null,
    queryFn: ({ signal }) => {
      if (approvalRequestId === null) {
        throw new Error('상신되지 않은 조정의 결재 진행은 조회하지 않습니다.');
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

export const isApprovalForbidden = (error: unknown): boolean => {
  return isForbidden(toApiError(error));
};

export const isApprovalNotFound = (error: unknown): boolean => {
  const apiError = toApiError(error);

  return apiError.kind === 'http' && apiError.status === 404;
};
