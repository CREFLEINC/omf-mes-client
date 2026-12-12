import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
  type UseQueryResult,
} from '@tanstack/react-query';

import { useApiClient } from '../../patterns/api-context';
import { ApiRequestError, runRequest } from '../../patterns/request';
import {
  NO_ORDER_EXCEPTION_TYPES,
  type ExcessCandidateListResult,
  type InboundAllocation,
  type UnallocatedListResult,
  type UnallocatedQuery,
} from './excess-types';
import { progressKeys } from './progress-queries';
import { scheduleKeys } from './queries';

export const EXCESS_PAGE_SIZE = 200;

export const excessKeys = {
  all: ['inbound-unallocated'] as const,
  list: (query: UnallocatedQuery) => ['inbound-unallocated', 'list', query] as const,
  candidates: (inboundReceiptLineId: number | null) =>
    ['inbound-unallocated', 'candidates', inboundReceiptLineId] as const,
};

export const isExcessUnavailable = (error: unknown): boolean =>
  error instanceof ApiRequestError && (error.httpStatus === 403 || error.httpStatus === 404);

export const useUnallocatedLines = (
  query: UnallocatedQuery,
  enabled = true,
): UseQueryResult<UnallocatedListResult> => {
  const { client } = useApiClient();
  const fullQuery: UnallocatedQuery = {
    ...query,
    excludeExceptionTypeCode: [...NO_ORDER_EXCEPTION_TYPES],
  };

  return useQuery({
    queryKey: excessKeys.list(fullQuery),
    enabled,
    retry: (count, error) => !isExcessUnavailable(error) && count < 2,
    queryFn: () =>
      runRequest(() =>
        client.GET('/logistics/inbound-unallocated', { params: { query: fullQuery } }),
      ),
  });
};

export const useExcessCandidates = (
  inboundReceiptLineId: number | null,
): UseQueryResult<ExcessCandidateListResult> => {
  const { client } = useApiClient();

  return useQuery({
    queryKey: excessKeys.candidates(inboundReceiptLineId),
    enabled: inboundReceiptLineId !== null,
    queryFn: () => {
      if (inboundReceiptLineId === null) {
        throw new Error('초과분을 고르기 전에는 후보를 조회하지 않습니다.');
      }

      return runRequest(() =>
        client.GET(
          '/logistics/inbound-receipt-lines/{inboundReceiptLineId}/allocation-candidates',
          { params: { path: { inboundReceiptLineId } } },
        ),
      );
    },
  });
};

export interface LinkVariables {
  inboundReceiptLineId: number;
  purchaseOrderLineId: number;
  qty: number;
}

export const ERP_PURCHASE_ORDER_KEYS = [
  ['erp-purchase-order', 'list'],
  ['erp-purchase-order', 'detail'],
] as const;

const useInvalidateAfterLink = (): (() => Promise<void>) => {
  const queryClient = useQueryClient();

  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: excessKeys.all }),
      queryClient.invalidateQueries({ queryKey: scheduleKeys.all }),
      queryClient.invalidateQueries({ queryKey: progressKeys.all }),
      ...ERP_PURCHASE_ORDER_KEYS.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    ]);
  };
};

export const useLinkExcess = (): UseMutationResult<InboundAllocation, Error, LinkVariables> => {
  const { client } = useApiClient();
  const invalidate = useInvalidateAfterLink();

  return useMutation({
    mutationFn: ({ inboundReceiptLineId, purchaseOrderLineId, qty }: LinkVariables) =>
      runRequest(() =>
        client.POST('/logistics/inbound-receipt-lines/{inboundReceiptLineId}/allocations', {
          params: { path: { inboundReceiptLineId } },
          body: { purchaseOrderLineId, qty },
        }),
      ),
    onSuccess: invalidate,
  });
};
